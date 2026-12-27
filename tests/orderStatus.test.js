require("dotenv").config();

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const request = require("supertest");

const app = require("../src/server");
const pool = require("../src/config/database");
const dispatchQueue = require("../src/config/dispatchQueue");
const createToken = (userId, role) => {
  return jwt.sign({ userId, role }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });
};

test("Order status API integration tests", async (t) => {
  const customerId = crypto.randomUUID();
  const restaurantId = crypto.randomUUID();
  const otherRestaurantId = crypto.randomUUID();
  const riderId = crypto.randomUUID();

  const paidOrderId = crypto.randomUUID();
  const unpaidOrderId = crypto.randomUUID();

  const userIds = [customerId, restaurantId, otherRestaurantId, riderId];

  const orderIds = [paidOrderId, unpaidOrderId];

  const customerToken = createToken(customerId, "customer");
  const restaurantToken = createToken(restaurantId, "restaurant");
  const otherRestaurantToken = createToken(otherRestaurantId, "restaurant");
  const riderToken = createToken(riderId, "rider");

  try {
    // Create test users
    for (const [index, userId] of userIds.entries()) {
      const roles = ["customer", "restaurant", "restaurant", "rider"];

      await pool.query(
        `INSERT INTO users (id, role, name, email)
         VALUES ($1, $2, $3, $4)`,
        [
          userId,
          roles[index],
          `Test User ${index + 1}`,
          `${userId}@test.local`,
        ],
      );
    }

    // Create test rider
    await pool.query(
      `INSERT INTO riders (user_id, capacity)
       VALUES ($1, 2)`,
      [riderId],
    );

    // Create paid and unpaid orders
    for (const orderId of orderIds) {
      await pool.query(
        `INSERT INTO orders (
          id,
          customer_id,
          restaurant_id,
          rider_id,
          total,
          drop_lat,
          drop_lng,
          idempotency_key,
          request_hash,
          paid_at
        )
        VALUES (
          $1, $2, $3, $4, 320, 17.385, 78.4867,
          $5, $6, $7
        )`,
        [
          orderId,
          customerId,
          restaurantId,
          riderId,
          `test_${orderId}`,
          "test_request_hash",
          orderId === paidOrderId ? new Date() : null,
        ],
      );
    }

    // Test invalid transition
    await t.test("Rejects invalid transition", async () => {
      const response = await request(app)
        .post(`/api/orders/${paidOrderId}/status`)
        .set("Authorization", `Bearer ${restaurantToken}`)
        .send({ status: "READY" });

      assert.equal(response.status, 400);
      assert.equal(
        response.body.message,
        "Invalid status transition or insufficient permissions",
      );
    });

    // Test unauthorized restaurant
    await t.test("Rejects unrelated restaurant", async () => {
      const response = await request(app)
        .post(`/api/orders/${paidOrderId}/status`)
        .set("Authorization", `Bearer ${otherRestaurantToken}`)
        .send({ status: "CANCELLED" });

      assert.equal(response.status, 403);
    });

    // Test unpaid order
    await t.test("Rejects acceptance of unpaid order", async () => {
      const response = await request(app)
        .post(`/api/orders/${unpaidOrderId}/status`)
        .set("Authorization", `Bearer ${restaurantToken}`)
        .send({ status: "ACCEPTED" });

      assert.equal(response.status, 402);
      assert.equal(
        response.body.message,
        "Order cannot be accepted before payment succeeds",
      );
    });

    // Test complete valid lifecycle
    await t.test("Allows valid order lifecycle", async () => {
      const transitions = [
        {
          status: "ACCEPTED",
          token: restaurantToken,
        },
        {
          status: "READY",
          token: restaurantToken,
        },
        {
          status: "PICKED_UP",
          token: riderToken,
        },
        {
          status: "DELIVERED",
          token: riderToken,
        },
      ];

      for (const transition of transitions) {
        const response = await request(app)
          .post(`/api/orders/${paidOrderId}/status`)
          .set("Authorization", `Bearer ${transition.token}`)
          .send({ status: transition.status });

        assert.equal(response.status, 200);
        assert.equal(response.body.data.status, transition.status);
      }
    });
  } finally {
    // Clean up only test records
    await pool.query(
      "DELETE FROM order_events WHERE order_id = ANY($1::uuid[])",
      [orderIds],
    );

    await pool.query("DELETE FROM offers WHERE order_id = ANY($1::uuid[])", [
      orderIds,
    ]);

    await pool.query(
      "DELETE FROM payment_events WHERE order_id = ANY($1::uuid[])",
      [orderIds],
    );

    await pool.query("DELETE FROM orders WHERE id = ANY($1::uuid[])", [
      orderIds,
    ]);

    await pool.query("DELETE FROM riders WHERE user_id = $1", [riderId]);

    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
  }
});
after(async () => {
  await dispatchQueue.close();
  await pool.end();
});
