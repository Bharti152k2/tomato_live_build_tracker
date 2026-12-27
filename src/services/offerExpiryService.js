const pool = require("../config/database");
const dispatchQueue = require("../config/dispatchQueue");

const enqueueNextDispatch = async (orderId, offerId) => {
  await dispatchQueue.add(
    "dispatch-order",
    { orderId },
    {
      jobId: `dispatch-order-${orderId}-${offerId}`,
    },
  );
};

const expireOffer = async (offerId) => {
  const client = await pool.connect();

  let orderId = null;
  let expired = false;
  let alreadyExpired = false;
  let remainingDelay = 0;

  try {
    await client.query("BEGIN");

    // Read the order ID first without locking the offer.
    const lookup = await client.query(
      `SELECT order_id
       FROM offers
       WHERE id = $1`,
      [offerId],
    );

    if (lookup.rows.length === 0) {
      await client.query("COMMIT");
      return { expired: false, reason: "Offer not found" };
    }

    orderId = lookup.rows[0].order_id;

    // Always lock the order first, matching acceptOffer.
    const orderResult = await client.query(
      `SELECT id, status, rider_id
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId],
    );

    if (orderResult.rows.length === 0) {
      await client.query("COMMIT");
      return { expired: false, reason: "Order not found" };
    }

    const order = orderResult.rows[0];

    // Lock the offer second.
    const offerResult = await client.query(
      `SELECT id, order_id, rider_id, status, expires_at
       FROM offers
       WHERE id = $1
       FOR UPDATE`,
      [offerId],
    );

    if (offerResult.rows.length === 0) {
      await client.query("COMMIT");
      return { expired: false, reason: "Offer not found" };
    }

    const offer = offerResult.rows[0];

    if (offer.status === "EXPIRED") {
      alreadyExpired = true;
      await client.query("COMMIT");
    } else if (offer.status !== "PENDING") {
      await client.query("COMMIT");
      return {
        expired: false,
        reason: "Offer is no longer pending",
      };
    } else {
      remainingDelay = new Date(offer.expires_at).getTime() - Date.now();

      if (remainingDelay > 0) {
        await client.query("COMMIT");

        await dispatchQueue.add(
          "expire-offer",
          { offerId },
          {
            delay: remainingDelay + 500,
            jobId: `expire-offer-retry-${offerId}-${Date.now()}`,
          },
        );

        return { expired: false, rescheduled: true };
      }

      const expiredOffer = await client.query(
        `UPDATE offers
         SET status = 'EXPIRED'
         WHERE id = $1
           AND status = 'PENDING'
         RETURNING rider_id`,
        [offerId],
      );

      if (expiredOffer.rows.length > 0) {
        await client.query(
          `UPDATE riders
           SET active_orders = active_orders - 1
           WHERE user_id = $1
             AND active_orders > 0`,
          [expiredOffer.rows[0].rider_id],
        );

        expired = true;
      }

      await client.query("COMMIT");
    }

    // Recovery: retry dispatch enqueue if the offer was already expired.
    if (expired || alreadyExpired) {
      if (order.status === "READY" && !order.rider_id) {
        await enqueueNextDispatch(orderId, offerId);
      }
    }

    return { expired, alreadyExpired, orderId };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

module.exports = { expireOffer };
