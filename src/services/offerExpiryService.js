const pool = require("../config/database");
const dispatchQueue = require("../config/dispatchQueue");

const expireOffer = async (offerId) => {
  const client = await pool.connect();

  let orderId = null;
  let expired = false;
  let remainingDelay = 0;

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `SELECT f.id, f.order_id, f.rider_id,
              f.status, f.expires_at
       FROM offers f
       JOIN orders o ON o.id = f.order_id
       WHERE f.id = $1
       FOR UPDATE OF f, o`,
      [offerId],
    );

    if (result.rows.length === 0) {
      await client.query("COMMIT");
      return { expired: false, reason: "Offer not found" };
    }

    const offer = result.rows[0];
    orderId = offer.order_id;

    if (offer.status !== "PENDING") {
      await client.query("COMMIT");
      return { expired: false, reason: "Offer is no longer pending" };
    }

    remainingDelay = new Date(offer.expires_at).getTime() - Date.now();

    if (remainingDelay > 0) {
      await client.query("COMMIT");

      // Retry after the actual remaining expiry time.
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
    }

    await client.query("COMMIT");
    expired = true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  if (expired) {
    await dispatchQueue.add(
      "dispatch-order",
      { orderId },
      { jobId: `dispatch-order-${orderId}-${offerId}` },
    );
  }

  return { expired, orderId };
};

module.exports = { expireOffer };
