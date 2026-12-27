require("dotenv").config();

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const request = require("supertest");

const app = require("../src/server");
const pool = require("../src/config/database");
const dispatchQueue = require("../src/config/dispatchQueue");
const SECRET = process.env.PAYMENT_WEBHOOK_SECRET;

const createSignature = (body, timestamp) => {
  return crypto
    .createHmac("sha256", SECRET)
    .update(`${timestamp}.${body}`)
    .digest("hex");
};

test("Payment webhook integration tests", async (t) => {
  const customerId = crypto.randomUUID();
  const restaurantId = crypto.randomUUID();
  const orderId = crypto.randomUUID();
  const eventId = `evt_test_${crypto.randomUUID()}`;

  const customerEmail = `${customerId}@test.local`;
  const restaurantEmail = `${restaurantId}@test.local`;

  // Create isolated test users and order
  await pool.query(
    `INSERT INTO users (id, role, name, email)
     VALUES
     ($1, 'customer', 'Test Customer', $3),
     ($2, 'restaurant', 'Test Restaurant', $4)`,
    [customerId, restaurantId, customerEmail, restaurantEmail],
  );

  await pool.query(
    `INSERT INTO orders (
      id, customer_id, restaurant_id,
      total, drop_lat, drop_lng,
      idempotency_key, request_hash
    )
    VALUES ($1, $2, $3, 320, 17.385, 78.4867, $4, $5)`,
    [orderId, customerId, restaurantId, `test_${orderId}`, "test_request_hash"],
  );

  try {
    const payload = {
      id: eventId,
      type: "payment.succeeded",
      data: {
        order_id: orderId,
        amount: 320,
      },
    };

    const body = JSON.stringify(payload);
    const timestamp = Math.floor(Date.now() / 1000);

    const signature = createSignature(body, timestamp);

    // Test 1: Reject forged signature
    await t.test("Rejects invalid webhook signature", async () => {
      const response = await request(app)
        .post("/api/payments/webhook")
        .set("Content-Type", "application/json")
        .set("X-Signature", `t=${timestamp},v1=${"a".repeat(64)}`)
        .send(body);

      assert.equal(response.status, 401);
      assert.equal(response.body.message, "Invalid webhook signature");
    });

    // Test 2: Accept valid payment
    await t.test("Accepts valid payment webhook", async () => {
      const response = await request(app)
        .post("/api/payments/webhook")
        .set("Content-Type", "application/json")
        .set("X-Signature", `t=${timestamp},v1=${signature}`)
        .send(body);

      assert.equal(response.status, 200);
      assert.equal(response.body.data.paid, true);
      assert.equal(response.body.data.order_id, orderId);

      const result = await pool.query(
        "SELECT paid_at FROM orders WHERE id = $1",
        [orderId],
      );

      assert.ok(result.rows[0].paid_at);
    });

    // Test 3: Reject duplicate event
    await t.test("Rejects duplicate webhook event", async () => {
      const response = await request(app)
        .post("/api/payments/webhook")
        .set("Content-Type", "application/json")
        .set("X-Signature", `t=${timestamp},v1=${signature}`)
        .send(body);

      assert.equal(response.status, 409);
      assert.equal(
        response.body.message,
        "Webhook event has already been processed",
      );
    });
  } finally {
    // Remove only the records created by this test
    await pool.query("DELETE FROM payment_events WHERE order_id = $1", [
      orderId,
    ]);

    await pool.query("DELETE FROM orders WHERE id = $1", [orderId]);

    await pool.query("DELETE FROM users WHERE id IN ($1, $2)", [
      customerId,
      restaurantId,
    ]);
  }
});
after(async () => {
  await dispatchQueue.close();
  await pool.end();
});
