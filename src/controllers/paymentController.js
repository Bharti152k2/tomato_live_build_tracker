const crypto = require("crypto");
const pool = require("../config/database");

const paymentWebhook = async (req, res, next) => {
  let client;

  try {
    const signatureHeader = req.headers["x-signature"];

    if (!signatureHeader || !req.rawBody) {
      return res.status(400).json({
        status: "error",
        message: "Missing webhook signature or raw request body",
        errors: [],
      });
    }

    // Extract timestamp and signature
    const timestampMatch = signatureHeader.match(/(?:^|,)t=(\d+)/);
    const signatureMatch = signatureHeader.match(/(?:^|,)v1=([a-f0-9]{64})/i);

    if (!timestampMatch || !signatureMatch) {
      return res.status(401).json({
        status: "error",
        message: "Invalid webhook signature format",
        errors: [],
      });
    }

    const timestamp = Number(timestampMatch[1]);
    const receivedSignature = signatureMatch[1];

    // Reject old or future-dated webhook requests
    const currentTime = Math.floor(Date.now() / 1000);

    if (Math.abs(currentTime - timestamp) > 300) {
      return res.status(401).json({
        status: "error",
        message: "Webhook timestamp expired",
        errors: [],
      });
    }

    // Generate expected HMAC signature
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;

    if (!secret) {
      throw new Error("Payment webhook secret is not configured");
    }

    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(`${timestamp}.${req.rawBody.toString("utf8")}`)
      .digest("hex");

    const expectedBuffer = Buffer.from(expectedSignature, "hex");
    const receivedBuffer = Buffer.from(receivedSignature, "hex");

    if (
      expectedBuffer.length !== receivedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
    ) {
      return res.status(401).json({
        status: "error",
        message: "Invalid webhook signature",
        errors: [],
      });
    }

    const { id, type, data } = req.body;

    if (
      !id ||
      type !== "payment.succeeded" ||
      !data?.order_id ||
      data.amount === undefined ||
      !Number.isFinite(Number(data.amount)) ||
      Number(data.amount) < 0
    ) {
      return res.status(400).json({
        status: "error",
        message: "Invalid payment webhook payload",
        errors: [],
      });
    }

    client = await pool.connect();

    await client.query("BEGIN");

    const orderResult = await client.query(
      `SELECT id, total, paid_at
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [data.order_id],
    );

    if (orderResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        status: "error",
        message: "Order not found",
        errors: [],
      });
    }

    const order = orderResult.rows[0];

    if (
      Math.round(Number(order.total) * 100) !==
      Math.round(Number(data.amount) * 100)
    ) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        status: "error",
        message: "Payment amount does not match order total",
        errors: [],
      });
    }
    // Check whether this webhook event was already processed
    const existingEvent = await client.query(
      `SELECT event_id
   FROM payment_events
   WHERE event_id = $1`,
      [id],
    );

    if (existingEvent.rows.length > 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        status: "error",
        message: "Webhook event has already been processed",
        errors: [],
      });
    }

    // Prevent a second payment for an already-paid order
    if (order.paid_at) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        status: "error",
        message: "Order has already been paid",
        errors: [],
      });
    }

    await client.query(
      `INSERT INTO payment_events (event_id, order_id, amount)
       VALUES ($1, $2, $3)`,
      [id, data.order_id, data.amount],
    );

    await client.query(
      `UPDATE orders
       SET paid_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [data.order_id],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",
      message: "Payment recorded successfully",
      data: {
        event_id: id,
        order_id: data.order_id,
        paid: true,
      },
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Payment rollback failed:", rollbackError);
      }
    }

    if (error.code === "23505") {
      return res.status(409).json({
        status: "error",
        message: "Webhook event has already been processed",
        errors: [],
      });
    }

    next(error);
  } finally {
    if (client) {
      client.release();
    }
  }
};

module.exports = { paymentWebhook };
