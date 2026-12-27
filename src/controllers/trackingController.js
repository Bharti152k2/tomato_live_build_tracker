const pool = require("../config/database");
const {
  getRiderLocation,
  isRiderOnline,
} = require("../services/riderLocationService");
const { calculateETA } = require("../services/etaService");

const streamOrderTracking = async (req, res, next) => {
  try {
    const { id: orderId } = req.params;
    const customerId = req.user.id;

    const result = await pool.query(
      `SELECT id, customer_id, rider_id, status, drop_lat, drop_lng
       FROM orders
       WHERE id = $1 AND customer_id = $2`,
      [orderId, customerId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: "error",
        message: "Order not found",
      });
    }

    const order = result.rows[0];

    if (!order.rider_id) {
      return res.status(409).json({
        status: "error",
        message: "No rider assigned to this order yet",
      });
    }

    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    res.flushHeaders?.();

    let closed = false;
    let polling = false;
    let previousOnlineStatus = null;

    const sendEvent = (event, data) => {
      if (!closed && !res.destroyed) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    sendEvent("connected", { orderId });

    const pollLocation = async () => {
      if (closed || polling) return;

      polling = true;

      try {
        const [location, online] = await Promise.all([
          getRiderLocation(order.rider_id),
          isRiderOnline(order.rider_id),
        ]);

        if (closed) return;

        if (online !== previousOnlineStatus) {
          sendEvent(online ? "rider_online" : "rider_offline", {
            orderId,
            riderId: order.rider_id,
            message: online ? "Rider is online" : "Rider is offline",
          });

          previousOnlineStatus = online;
        }

        if (!online || !location) return;

        sendEvent("location", {
          orderId,
          ...location,
          updatedAt: new Date().toISOString(),
        });

        const eta = calculateETA(
          location.latitude,
          location.longitude,
          Number(order.drop_lat),
          Number(order.drop_lng),
        );

        sendEvent("eta", {
          orderId,
          ...eta,
          updatedAt: new Date().toISOString(),
        });
      } catch (error) {
        console.error("Tracking error:", error.message);
        sendEvent("tracking_error", {
          message: "Unable to retrieve tracking information",
        });
      } finally {
        polling = false;
      }
    };

    await pollLocation();

    const interval = setInterval(pollLocation, 2000);

    req.on("close", () => {
      closed = true;
      clearInterval(interval);
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { streamOrderTracking };