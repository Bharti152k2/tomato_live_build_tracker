const dispatchQueue = require("../config/dispatchQueue");
const pool = require("../config/database");
const { findAvailableNearbyRiders } = require("./riderLocationService");

const configuredTimeout = Number(process.env.OFFER_TIMEOUT_SECONDS);
const OFFER_TIMEOUT_SECONDS =
  Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? configuredTimeout
    : 30;

const dispatchOrder = async (orderId) => {
  console.log("[DISPATCH TRACE] Starting dispatch:", orderId);

  const orderResult = await pool.query(
    `SELECT o.id, o.status, o.rider_id,
            o.restaurant_id,
            u.lat AS restaurant_lat,
            u.lng AS restaurant_lng
     FROM orders o
     LEFT JOIN users u ON u.id = o.restaurant_id
     WHERE o.id = $1`,
    [orderId],
  );

  console.log("[DISPATCH TRACE] Order query:", orderResult.rows);

  if (orderResult.rows.length === 0) {
    throw new Error(`Order ${orderId} not found`);
  }

  const order = orderResult.rows[0];

  if (order.status !== "READY") {
    console.log("[DISPATCH TRACE] EXIT: Order status is", order.status);
    return { skipped: true, reason: "Order is not READY", orderId };
  }

  if (order.rider_id) {
    console.log(
      "[DISPATCH TRACE] EXIT: Rider already assigned:",
      order.rider_id,
    );
    return { skipped: true, reason: "Rider already assigned", orderId };
  }

  if (order.restaurant_lat == null || order.restaurant_lng == null) {
    console.log("[DISPATCH TRACE] EXIT: Restaurant coordinates missing");
    throw new Error("Restaurant location is missing");
  }

  console.log("[DISPATCH TRACE] Searching nearby riders");

  const candidates = await findAvailableNearbyRiders(
    Number(order.restaurant_lat),
    Number(order.restaurant_lng),
  );

  console.log("[DISPATCH TRACE] Eligible candidates:", candidates);

  for (const candidate of candidates) {
    const client = await pool.connect();
    let committed = false;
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
        return { skipped: true, reason: "Order no longer available", orderId };
      }

      const previousOffer = await client.query(
        `SELECT id FROM offers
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
           order_id, rider_id, status, expires_at
         )
         VALUES (
           $1, $2, 'PENDING',
           NOW() + ($3 * INTERVAL '1 second')
         )
         RETURNING id, order_id, rider_id, status, expires_at`,
        [orderId, candidate.member, OFFER_TIMEOUT_SECONDS],
      );

      offer = offerResult.rows[0];

      await client.query("COMMIT");
      committed = true;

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
        console.error("[DISPATCH TRACE] Expiry scheduling failed:", queueError);
        throw queueError;
      }

      console.log("[DISPATCH TRACE] Offer created:", offer);

      return {
        assigned: false,
        orderId,
        riderId: candidate.member,
        offer,
        message: "Rider offer created",
      };
    } catch (error) {
      if (!committed) {
        await client.query("ROLLBACK").catch(() => {});
      }
      throw error;
    } finally {
      client.release();
    }
  }

  console.log("[DISPATCH TRACE] No eligible candidates found");

  return {
    assigned: false,
    orderId,
    message: "No eligible riders available",
  };
};

module.exports = { dispatchOrder };
