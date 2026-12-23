const crypto = require("crypto");
const pool = require("../config/database");

const createOrder = async (req, res, next) => {
  let client;

  try {
    const customerId = req.user.id;
    const idempotencyKey = req.headers["idempotency-key"];

    if (!idempotencyKey || !idempotencyKey.trim()) {
      return res.status(400).json({
        status: "error",
        message: "Idempotency-Key header is required",
        errors: [],
      });
    }

    const { restaurant_id, items, total, drop_lat, drop_lng } = req.body;

    const requestPayload = {
      restaurant_id,
      items,
      total,
      drop_lat,
      drop_lng,
    };

    const requestHash = crypto
      .createHash("sha256")
      .update(JSON.stringify(requestPayload))
      .digest("hex");

    client = await pool.connect();

    await client.query("BEGIN");

    const result = await client.query(
      `INSERT INTO orders (
        customer_id,
        restaurant_id,
        items,
        total,
        drop_lat,
        drop_lng,
        idempotency_key,
        request_hash
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (customer_id, idempotency_key)
      DO NOTHING
      RETURNING *`,
      [
        customerId,
        restaurant_id,
        JSON.stringify(items),
        total,
        drop_lat,
        drop_lng,
        idempotencyKey,
        requestHash,
      ],
    );

    // A new order was created
    if (result.rows.length > 0) {
      await client.query("COMMIT");

      return res.status(201).json({
        status: "success",
        message: "Order created successfully",
        data: result.rows[0],
      });
    }

    // The key already exists: retrieve the original order
    const existingOrder = await client.query(
      `SELECT *
       FROM orders
       WHERE customer_id = $1
       AND idempotency_key = $2`,
      [customerId, idempotencyKey],
    );

    const order = existingOrder.rows[0];

    if (!order) {
      throw new Error("Existing idempotent order could not be retrieved");
    }

    await client.query("COMMIT");

    if (order.request_hash !== requestHash) {
      return res.status(409).json({
        status: "error",
        message: "Idempotency key already used with a different request",
        errors: [],
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Order already exists",
      data: order,
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Transaction rollback failed:", rollbackError);
      }
    }

    next(error);
  } finally {
    if (client) {
      client.release();
    }
  }
};

module.exports = { createOrder };
