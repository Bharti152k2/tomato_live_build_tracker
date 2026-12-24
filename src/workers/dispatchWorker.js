require("dotenv").config();

const { Worker } = require("bullmq");
const connection = require("../config/bullmqConnection");
const pool = require("../config/database");

const processDispatchJob = async (job) => {
  const { orderId } = job.data;

  console.log(`Processing dispatch job for order: ${orderId}`);

  // Fetch the latest order status from PostgreSQL
  const result = await pool.query(
    `SELECT id, status
     FROM orders
     WHERE id = $1`,
    [orderId],
  );

  if (result.rows.length === 0) {
    throw new Error(`Order ${orderId} not found`);
  }

  const order = result.rows[0];

  // Only READY orders can enter dispatch
  if (order.status !== "READY") {
    console.log(`Order ${orderId} is ${order.status}. Dispatch skipped.`);
    return { skipped: true, status: order.status };
  }

  // Nearest-rider selection will be implemented in the next task.
  console.log(`Order ${orderId} is ready for rider dispatch.`);

  return {
    orderId,
    status: order.status,
    message: "Order is ready for dispatch processing",
  };
};

const dispatchWorker = new Worker("order-dispatch", processDispatchJob, {
  connection,
  concurrency: 5,
});

dispatchWorker.on("completed", (job, result) => {
  console.log(`Dispatch job ${job.id} completed:`, result);
});

dispatchWorker.on("failed", (job, error) => {
  console.error(`Dispatch job ${job?.id} failed:`, error.message);
});

dispatchWorker.on("error", (error) => {
  console.error("Dispatch worker error:", error);
});

console.log("Tomato Live dispatch worker is running.");

const shutdown = async () => {
  console.log("Shutting down dispatch worker...");

  await dispatchWorker.close();
  await pool.end();

  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
