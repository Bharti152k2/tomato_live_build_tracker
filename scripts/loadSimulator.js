require("dotenv").config();

const crypto = require("crypto");

const BASE_URL = (process.env.BASE_URL || "https://tomato-live-tracker-api.onrender.com").replace(/\/$/, "");
const SECRET = process.env.PAYMENT_WEBHOOK_SECRET;
const TOTAL_ORDERS = 200;
const TOTAL_RIDERS = 100;
const NEAR = { lat: 17.385, lng: 78.4867 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(25000),
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(`${options.method || "GET"} ${path}: HTTP ${response.status} - ${body.message || JSON.stringify(body)}`);
  }

  return body;
}

async function mapLimit(items, limit, callback) {
  let index = 0;

  const workers = Array.from({ length: limit }, async () => {
    while (index < items.length) {
      const current = index++;
      await callback(items[current], current);
    }
  });

  await Promise.all(workers);
}

function makeSignature(body) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto
    .createHmac("sha256", SECRET)
    .update(`${timestamp}.${body}`)
    .digest("hex");

  return `t=${timestamp},v1=${signature}`;
}

async function main() {
  if (!SECRET) {
    throw new Error("PAYMENT_WEBHOOK_SECRET is missing. Check your local .env file.");
  }

  console.log(`Target API: ${BASE_URL}`);
  console.log("Creating 100 riders, 2 restaurants and 200 customers...");

  const actors = await api("/api/eval/actors", {
    method: "POST",
    body: JSON.stringify({
      riders: TOTAL_RIDERS,
      restaurants: 2,
      customers: TOTAL_ORDERS,
      near: NEAR,
      rider_capacity: 2,
    }),
  });

  const riders = actors.riders;
  const restaurants = actors.restaurants;
  const customers = actors.customers;

  console.log(`Actors created: ${riders.length} riders, ${restaurants.length} restaurants, ${customers.length} customers.`);

  let stopPings = false;
  let stopOfferPolling = false;

  let locationUpdates = 0;
  let ordersCreated = 0;
  let orderFailures = 0;
  let offersAccepted = 0;
  let ordersDelivered = 0;
  let offerFailures = 0;

  const seenOffers = new Set();
  const processingOffers = new Set();

  // Keep every rider's heartbeat alive and simulate small GPS movements.
  async function pingRiders() {
    while (!stopPings) {
      await mapLimit(riders, 20, async (rider, index) => {
        const angle = (Date.now() / 15000 + index) % (Math.PI * 2);
        const distance = 0.004;

        const lat = NEAR.lat + Math.sin(angle) * distance;
        const lng = NEAR.lng + Math.cos(angle) * distance;

        try {
          await api(`/api/riders/${rider.id}/location`, {
            method: "POST",
            headers: { Authorization: `Bearer ${rider.token}` },
            body: JSON.stringify({ lat, lng }),
          });
          locationUpdates++;
        } catch (error) {
          console.error(`Location ping failed for rider ${rider.id}: ${error.message}`);
        }
      });

      if (!stopPings) await sleep(5000);
    }
  }

  // Poll offers while orders are being created, so the 30-second
  // offer expiry does not elapse while the simulator is preparing orders.
  async function pollOffers() {
    while (!stopOfferPolling || processingOffers.size > 0) {
      await mapLimit(riders, 20, async (rider) => {
        try {
          const result = await api(`/api/riders/${rider.id}/offers`, {
            headers: { Authorization: `Bearer ${rider.token}` },
          });

          for (const offer of result.offers || []) {
            if (seenOffers.has(offer.offer_id) || processingOffers.has(offer.offer_id)) {
              continue;
            }

            seenOffers.add(offer.offer_id);
            processingOffers.add(offer.offer_id);

            // Process independently so one expired offer doesn't stop polling.
            (async () => {
              try {
                await api(`/api/riders/${rider.id}/offers/${offer.offer_id}/accept`, {
                  method: "POST",
                  headers: { Authorization: `Bearer ${rider.token}` },
                  body: JSON.stringify({}),
                });

                offersAccepted++;

                await api(`/api/orders/${offer.order_id}/status`, {
                  method: "POST",
                  headers: { Authorization: `Bearer ${rider.token}` },
                  body: JSON.stringify({ status: "PICKED_UP" }),
                });

                await api(`/api/orders/${offer.order_id}/status`, {
                  method: "POST",
                  headers: { Authorization: `Bearer ${rider.token}` },
                  body: JSON.stringify({ status: "DELIVERED" }),
                });

                ordersDelivered++;
                console.log(`Delivered ${ordersDelivered}/${TOTAL_ORDERS}`);
              } catch (error) {
                offerFailures++;
                console.error(`Offer ${offer.offer_id} failed: ${error.message}`);
              } finally {
                processingOffers.delete(offer.offer_id);
              }
            })();
          }
        } catch (error) {
          console.error(`Offer polling failed for rider ${rider.id}: ${error.message}`);
        }
      });

      await sleep(1500);
    }
  }

  // Start rider heartbeats and offer polling before creating orders.
  const pingTask = pingRiders();
  const offerTask = pollOffers();

  console.log("Creating, paying and marking 200 orders READY...");

  const orderIndexes = Array.from({ length: TOTAL_ORDERS }, (_, i) => i);

  await mapLimit(orderIndexes, 10, async (i) => {
    const customer = customers[i];
    const restaurant = restaurants[i % restaurants.length];
    const idempotencyKey = `load-${crypto.randomUUID()}`;

    try {
      const created = await api("/api/orders", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${customer.token}`,
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          restaurant_id: restaurant.id,
          items: [{ name: "Simulation meal", quantity: 1, price: 100 }],
          total: 100,
          drop_lat: NEAR.lat + (Math.random() - 0.5) * 0.01,
          drop_lng: NEAR.lng + (Math.random() - 0.5) * 0.01,
        }),
      });

      const orderId = created.data.id;
      ordersCreated++;

      const paymentPayload = {
        id: `evt_load_${crypto.randomUUID()}`,
        type: "payment.succeeded",
        data: { order_id: orderId, amount: 100 },
      };

      const paymentBody = JSON.stringify(paymentPayload);

      await api("/api/payments/webhook", {
        method: "POST",
        headers: { "X-Signature": makeSignature(paymentBody) },
        body: paymentBody,
      });

      await api(`/api/orders/${orderId}/status`, {
        method: "POST",
        headers: { Authorization: `Bearer ${restaurant.token}` },
        body: JSON.stringify({ status: "ACCEPTED" }),
      });

      await api(`/api/orders/${orderId}/status`, {
        method: "POST",
        headers: { Authorization: `Bearer ${restaurant.token}` },
        body: JSON.stringify({ status: "READY" }),
      });

      if (ordersCreated % 20 === 0) {
        console.log(`Orders ready: ${ordersCreated}/${TOTAL_ORDERS}`);
      }
    } catch (error) {
      orderFailures++;
      console.error(`Order ${i + 1} failed: ${error.message}`);
    }
  });

  console.log("All order creation attempts finished. Waiting for dispatch and delivery...");

  const deadline = Date.now() + 180000;

  while (ordersDelivered < ordersCreated && Date.now() < deadline) {
    await sleep(2000);
  }

  stopOfferPolling = true;
  await offerTask;

  stopPings = true;
  await pingTask;

  console.log("\n========== LOAD SIMULATION REPORT ==========");
  console.log(`Riders created:          ${riders.length}`);
  console.log(`Customers created:       ${customers.length}`);
  console.log(`Restaurants created:     ${restaurants.length}`);
  console.log(`Orders created:          ${ordersCreated}`);
  console.log(`Order creation failures: ${orderFailures}`);
  console.log(`Rider location updates:  ${locationUpdates}`);
  console.log(`Offers accepted:         ${offersAccepted}`);
  console.log(`Orders delivered:        ${ordersDelivered}`);
  console.log(`Offer processing errors: ${offerFailures}`);
  console.log(`Orders not delivered:    ${ordersCreated - ordersDelivered}`);
  console.log("=============================================");
}

main().catch((error) => {
  console.error("\nSIMULATOR FAILED:", error.message);
  process.exitCode = 1;
});

