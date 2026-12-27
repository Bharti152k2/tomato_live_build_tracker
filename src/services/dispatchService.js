const dispatchQueue = require("../config/dispatchQueue");
const pool = require("../config/database");
const { findAvailableNearbyRiders } = require("./riderLocationService");

const configuredTimeout = Number(process.env.OFFER_TIMEOUT_SECONDS);
const OFFER_TIMEOUT_SECONDS =
  Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? configuredTimeout
    : 30;

const compensateFailedOffer = async (offerId, orderId) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Follow the same order-first locking convention.
    await client.query(`SELECT id FROM orders WHERE id = $1 FOR UPDATE`, [
      orderId,
    ]);

    const result = await client.query(
      `UPDATE offers
       SET status = 'CANCELLED'
       WHERE id = $1
         AND status = 'PENDING'
       RETURNING rider_id`,
      [offerId],
    );

    if (result.rows.length > 0) {
      await client.query(
        `UPDATE riders
         SET active_orders = active_orders - 1
         WHERE user_id = $1
           AND active_orders > 0`,
        [result.rows[0].rider_id],
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

const dispatchOrder = async (orderId) => {
  const orderResult = await pool.query(
    `SELECT o.id, o.status, o.rider_id,
            u.lat AS restaurant_lat,
            u.lng AS restaurant_lng
     FROM orders o
     JOIN users u ON u.id = o.restaurant_id
     WHERE o.id = $1`,
    [orderId],
  );

  if (orderResult.rows.length === 0) {
    throw new Error(`Order ${orderId} not found`);
  }

  const order = orderResult.rows[0];

  if (order.status !== "READY" || order.rider_id) {
    return {
      skipped: true,
      reason: "Order is not available for dispatch",
    };
  }

  if (order.restaurant_lat == null || order.restaurant_lng == null) {
    throw new Error("Restaurant location is missing");
  }

  const candidates = await findAvailableNearbyRiders(
    Number(order.restaurant_lat),
    Number(order.restaurant_lng),
  );

  for (const candidate of candidates) {
    const client = await pool.connect();
    let transactionCommitted = false;
    let offer = null;

    try {
      await client.query("BEGIN");

      const lockedOrder = await client.query(
        `SELECT id, status, rider_id
         FROM orders
         WHERE id = $1
         FOR UPDATE`,
        [orderId],
      );

      if (
        lockedOrder.rows.length === 0 ||
        lockedOrder.rows[0].status !== "READY" ||
        lockedOrder.rows[0].rider_id
      ) {
        await client.query("ROLLBACK");

        return {
          skipped: true,
          reason: "Order is no longer available",
        };
      }

      const previousOffer = await client.query(
        `SELECT id
         FROM offers
         WHERE order_id = $1 AND rider_id = $2`,
        [orderId, candidate.member],
      );

      if (previousOffer.rows.length > 0) {
        await client.query("ROLLBACK");
        continue;
      }

      const reservation = await client.query(
        `UPDATE riders
         SET active_orders = active_orders + 1
         WHERE user_id = $1
           AND active_orders < capacity
         RETURNING user_id`,
        [candidate.member],
      );

      if (reservation.rows.length === 0) {
        await client.query("ROLLBACK");
        continue;
      }

      const offerResult = await client.query(
        `INSERT INTO offers (
           order_id,
           rider_id,
           status,
           expires_at
         )
         VALUES (
           $1,
           $2,
           'PENDING',
           NOW() + ($3 * INTERVAL '1 second')
         )
         RETURNING id, order_id, rider_id, status, expires_at`,
        [orderId, candidate.member, OFFER_TIMEOUT_SECONDS],
      );

      offer = offerResult.rows[0];

      await client.query("COMMIT");
      transactionCommitted = true;

      try {
        await dispatchQueue.add(
          "expire-offer",
          { offerId: offer.id },
          {
            delay: OFFER_TIMEOUT_SECONDS * 1000,
            jobId: `expire-offer-${offer.id}`,
          },
        );
      } catch (queueError) {
        console.error(
          `Expiry scheduling failed for offer ${offer.id}:`,
          queueError,
        );

        // Release the reservation if the offer is still pending.
        await compensateFailedOffer(offer.id, orderId);

        throw queueError;
      }

      return {
        assigned: false,
        orderId,
        riderId: candidate.member,
        offer,
        message: "Rider offer created",
      };
    } catch (error) {
      if (!transactionCommitted) {
        await client.query("ROLLBACK").catch(() => {});
      }

      throw error;
    } finally {
      client.release();
    }
  }

  return {
    assigned: false,
    orderId,
    message: "No eligible riders available",
  };
};

module.exports = {
  dispatchOrder,
};
