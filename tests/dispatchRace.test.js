require("dotenv").config();

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const request = require("supertest");

const app = require("../src/server");
const pool = require("../src/config/database");
const dispatchQueue = require("../src/config/dispatchQueue");

const createToken = (userId, role) =>
  jwt.sign({ userId, role }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

test("Concurrent offer acceptance prevents double assignment", async () => {
  const customerId = crypto.randomUUID();
  const restaurantId = crypto.randomUUID();
  const riderId = crypto.randomUUID();

  const orderId = crypto.randomUUID();
  const offerId = crypto.randomUUID();

  const userIds = [customerId, restaurantId, riderId];

  const riderToken = createToken(riderId, "rider");

  try {
    // Create test users.
    await pool.query(
      `INSERT INTO users (id, role, name, email)
       VALUES
       ($1, 'customer', 'Race Customer', $4),
       ($2, 'restaurant', 'Race Restaurant', $5),
       ($3, 'rider', 'Race Rider', $6)`,
      [
        customerId,
        restaurantId,
        riderId,
        `${customerId}@test.local`,
        `${restaurantId}@test.local`,
        `${riderId}@test.local`,
      ],
    );

    // Create rider with capacity 2.
    await pool.query(
      `INSERT INTO riders (user_id, capacity, active_orders)
       VALUES ($1, 2, 1)`,
      [riderId],
    );

    // Create a paid READY order.
    await pool.query(
      `INSERT INTO orders (
        id,
        customer_id,
        restaurant_id,
        status,
        total,
        drop_lat,
        drop_lng,
        idempotency_key,
        request_hash,
        paid_at
      )
      VALUES (
        $1, $2, $3, 'READY', 300, 17.385, 78.4867,
        $4, $5, NOW()
      )`,
      [orderId, customerId, restaurantId, `race_${orderId}`, "race_test_hash"],
    );

    // Create a pending offer.
    await pool.query(
      `INSERT INTO offers (
        id, order_id, rider_id, status, expires_at
      )
      VALUES ($1, $2, $3, 'PENDING', NOW() + INTERVAL '5 minutes')`,
      [offerId, orderId, riderId],
    );

    // Send two acceptance requests simultaneously.
    const endpoint = `/api/riders/${riderId}/offers/${offerId}/accept`;

    const responses = await Promise.all([
      request(app).post(endpoint).set("Authorization", `Bearer ${riderToken}`),

      request(app).post(endpoint).set("Authorization", `Bearer ${riderToken}`),
    ]);

    const statuses = responses.map((response) => response.status).sort();

    // Exactly one request must succeed.
    assert.deepEqual(statuses, [200, 409]);

    // Verify database assignment.
    const orderResult = await pool.query(
      `SELECT rider_id, status
       FROM orders
       WHERE id = $1`,
      [orderId],
    );

    assert.equal(orderResult.rows[0].rider_id, riderId);
    assert.equal(orderResult.rows[0].status, "READY");

    // Verify offer was accepted only once.
    const offerResult = await pool.query(
      `SELECT status
       FROM offers
       WHERE id = $1`,
      [offerId],
    );

    assert.equal(offerResult.rows[0].status, "ACCEPTED");

    // Acceptance must not reserve capacity a second time.
    const riderResult = await pool.query(
      `SELECT active_orders, capacity
       FROM riders
       WHERE user_id = $1`,
      [riderId],
    );

    assert.equal(riderResult.rows[0].active_orders, 1);
    assert.equal(riderResult.rows[0].capacity, 2);
  } finally {
    await pool.query("DELETE FROM offers WHERE id = $1", [offerId]);

    await pool.query("DELETE FROM order_events WHERE order_id = $1", [orderId]);

    await pool.query("DELETE FROM payment_events WHERE order_id = $1", [
      orderId,
    ]);

    await pool.query("DELETE FROM orders WHERE id = $1", [orderId]);

    await pool.query("DELETE FROM riders WHERE user_id = $1", [riderId]);

    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
  }
});
after(async () => {
  await dispatchQueue.close();
  await pool.end();
});
