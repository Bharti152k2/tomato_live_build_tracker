const crypto = require("crypto");
const pool = require("../config/database");
const dispatchQueue = require("../config/dispatchQueue");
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
      await client.query(
        `INSERT INTO order_events (order_id, status, actor_id)
   VALUES ($1, $2, $3)`,
        [result.rows[0].id, "PLACED", customerId],
      );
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

const getOrder = async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `SELECT id, customer_id, restaurant_id, rider_id, status, total
       FROM orders
       WHERE id = $1`,
      [id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: "error",
        message: "Order not found",
        errors: [],
      });
    }

    const order = result.rows[0];
    const { role, id: userId } = req.user;

    const isAuthorized =
      role === "admin" ||
      (role === "customer" && order.customer_id === userId) ||
      (role === "restaurant" && order.restaurant_id === userId) ||
      (role === "rider" && order.rider_id === userId);

    if (!isAuthorized) {
      return res.status(403).json({
        status: "error",
        message: "You do not have permission to access this order",
        errors: [],
      });
    }

    return res.status(200).json({
      status: "success",
      data: {
        id: order.id,
        status: order.status,
        total: order.total,
      },
    });
  } catch (error) {
    next(error);
  }
};

const updateOrderStatus = async (req, res, next) => {
  let client;

  try {
    const { id } = req.params;
    const { status: nextStatus } = req.body;
    const { id: userId, role } = req.user;

    const validStatuses = [
      "PLACED",
      "ACCEPTED",
      "READY",
      "PICKED_UP",
      "DELIVERED",
      "CANCELLED",
    ];

    if (!validStatuses.includes(nextStatus)) {
      return res.status(400).json({
        status: "error",
        message: "Invalid order status",
        errors: [],
      });
    }

    client = await pool.connect();
    await client.query("BEGIN");

    const result = await client.query(
      `SELECT *
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [id],
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        status: "error",
        message: "Order not found",
        errors: [],
      });
    }

    const order = result.rows[0];

    const transitions = {
      PLACED: {
        ACCEPTED: ["restaurant"],
        CANCELLED: ["customer", "restaurant", "admin"],
      },
      ACCEPTED: {
        READY: ["restaurant"],
        CANCELLED: ["restaurant", "admin"],
      },
      READY: {
        PICKED_UP: ["rider"],
        CANCELLED: ["restaurant", "admin"],
      },
      PICKED_UP: {
        DELIVERED: ["rider"],
      },
    };

    const allowedRoles = transitions[order.status]?.[nextStatus];

    if (!allowedRoles || !allowedRoles.includes(role)) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        status: "error",
        message: "Invalid status transition or insufficient permissions",
        errors: [],
      });
    }

    if (
      (role === "customer" && order.customer_id !== userId) ||
      (role === "restaurant" && order.restaurant_id !== userId) ||
      (role === "rider" && order.rider_id !== userId)
    ) {
      await client.query("ROLLBACK");

      return res.status(403).json({
        status: "error",
        message: "You do not have permission to update this order",
        errors: [],
      });
    }

    if (
      order.status === "PLACED" &&
      nextStatus === "ACCEPTED" &&
      !order.paid_at
    ) {
      await client.query("ROLLBACK");

      return res.status(402).json({
        status: "error",
        message: "Order cannot be accepted before payment succeeds",
        errors: [],
      });
    }

    // Release capacity when an assigned rider completes delivery.
    if (order.status === "PICKED_UP" && nextStatus === "DELIVERED") {
      await client.query(
        `UPDATE riders
         SET active_orders = active_orders - 1
         WHERE user_id = $1
           AND active_orders > 0`,
        [order.rider_id],
      );
    }

    // On cancellation, cancel any pending offer and release its reservation.
    if (nextStatus === "CANCELLED") {
      const pendingOffer = await client.query(
        `UPDATE offers
         SET status = 'CANCELLED'
         WHERE order_id = $1
           AND status = 'PENDING'
         RETURNING rider_id`,
        [id],
      );

      for (const offer of pendingOffer.rows) {
        await client.query(
          `UPDATE riders
           SET active_orders = active_orders - 1
           WHERE user_id = $1
             AND active_orders > 0`,
          [offer.rider_id],
        );
      }

      // If an offer was already accepted, release the assigned rider.
      if (order.rider_id) {
        await client.query(
          `UPDATE riders
           SET active_orders = active_orders - 1
           WHERE user_id = $1
             AND active_orders > 0`,
          [order.rider_id],
        );
      }
    }

    const updatedOrder = await client.query(
      `UPDATE orders
       SET status = $1,
           updated_at = NOW()
       WHERE id = $2
       RETURNING id, status, total`,
      [nextStatus, id],
    );
    await client.query(
      `INSERT INTO order_events (order_id, status, actor_id)
   VALUES ($1, $2, $3)`,
      [id, nextStatus, userId],
    );
    await client.query("COMMIT");

    if (order.status === "ACCEPTED" && nextStatus === "READY") {
      try {
        await dispatchQueue.add(
          "dispatch-order",
          { orderId: id },
          { jobId: `dispatch-order-${id}` },
        );

        console.log(`Dispatch job queued for order: ${id}`);
      } catch (queueError) {
        console.error(`Failed to queue dispatch for order ${id}:`, queueError);
      }
    }

    return res.status(200).json({
      status: "success",
      message: "Order status updated successfully",
      data: updatedOrder.rows[0],
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Rollback failed:", rollbackError);
      }
    }

    next(error);
  } finally {
    if (client) {
      client.release();
    }
  }
};

module.exports = {
  createOrder,
  getOrder,
  updateOrderStatus,
};
