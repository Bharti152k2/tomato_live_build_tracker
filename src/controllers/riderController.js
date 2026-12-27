const pool = require("../config/database");
const { updateRiderLocation } = require("../services/riderLocationService");

const updateLocation = async (req, res, next) => {
  try {
    const riderId = req.params.id || req.user.id;

    if (riderId !== req.user.id) {
      return res.status(403).json({
        status: "error",
        message: "You can only update your own location",
      });
    }

    const { lat, lng } = req.body;

    const location = await updateRiderLocation(riderId, lat, lng);

    return res.status(200).json({
      status: "success",
      message: "Rider location updated successfully",
      data: location,
    });
  } catch (error) {
    next(error);
  }
};

const getOffers = async (req, res, next) => {
  try {
    const riderId = req.user.id;

    if (req.params.id !== riderId) {
      return res.status(403).json({
        status: "error",
        message: "You can only view your own offers",
      });
    }

    const result = await pool.query(
      `SELECT id AS offer_id, order_id
       FROM offers
       WHERE rider_id = $1
         AND status = 'PENDING'
         AND expires_at > NOW()
       ORDER BY created_at ASC`,
      [riderId],
    );

    return res.status(200).json({
      status: "success",
      offers: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

const acceptOffer = async (req, res, next) => {
  const client = await pool.connect();

  try {
    const riderId = req.user.id;
    const { id, offerId } = req.params;

    if (id !== riderId) {
      return res.status(403).json({
        status: "error",
        message: "You can only accept your own offers",
      });
    }

    await client.query("BEGIN");

    // First find which order this offer belongs to.
    const offerLookup = await client.query(
      `SELECT order_id
       FROM offers
       WHERE id = $1`,
      [offerId],
    );

    if (!offerLookup.rows.length) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        status: "error",
        message: "Offer not found",
      });
    }

    const orderId = offerLookup.rows[0].order_id;

    // Lock the order first to prevent competing assignments.
    const orderResult = await client.query(
      `SELECT id, status, rider_id
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId],
    );

    if (!orderResult.rows.length) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        status: "error",
        message: "Order not found",
      });
    }

    // Then lock the offer.
    const offerResult = await client.query(
      `SELECT id, order_id, rider_id, status, expires_at
       FROM offers
       WHERE id = $1
       FOR UPDATE`,
      [offerId],
    );

    const offer = offerResult.rows[0];
    const order = orderResult.rows[0];

    if (offer.rider_id !== riderId) {
      await client.query("ROLLBACK");

      return res.status(403).json({
        status: "error",
        message: "This offer does not belong to you",
      });
    }

    if (offer.status !== "PENDING") {
      await client.query("ROLLBACK");

      return res.status(409).json({
        status: "error",
        message: "This offer is no longer pending",
      });
    }

    if (new Date(offer.expires_at).getTime() <= Date.now()) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        status: "error",
        message: "This offer has expired",
      });
    }

    if (order.status !== "READY" || order.rider_id !== null) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        status: "error",
        message: "This order is no longer available for assignment",
      });
    }

    await client.query(
      `UPDATE offers
       SET status = 'ACCEPTED'
       WHERE id = $1`,
      [offerId],
    );

    await client.query(
      `UPDATE orders
       SET rider_id = $1, updated_at = NOW()
       WHERE id = $2`,
      [riderId, orderId],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",
      message: "Offer accepted successfully",
      data: {
        offer_id: offerId,
        order_id: orderId,
        rider_id: riderId,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally {
    client.release();
  }
};

module.exports = {
  updateLocation,
  getOffers,
  acceptOffer,
};
