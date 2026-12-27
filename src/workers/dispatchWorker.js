require("dotenv").config();

const { Worker } = require("bullmq");
const connection = require("../config/bullmqConnection");
const pool = require("../config/database");
const redisClient = require("../config/redis");

const { dispatchOrder } = require("../services/dispatchService");
const { expireOffer } = require("../services/offerExpiryService");

let dispatchWorker;

const processDispatchJob = async (job) => {
  if (job.name === "dispatch-order") {
    const { orderId } = job.data;

    console.log(`Processing dispatch job for order: ${orderId}`);

    return await dispatchOrder(orderId);
  }

  if (job.name === "expire-offer") {
    const { offerId } = job.data;

    console.log(`Checking expiry for offer: ${offerId}`);

    return await expireOffer(offerId);
  }

  throw new Error(`Unknown dispatch job: ${job.name}`);
};

const startWorker = async () => {
  // Connect this process's Redis client before processing jobs.
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }

  console.log("Worker Redis client connected.");

  dispatchWorker = new Worker("order-dispatch", processDispatchJob, {
    connection,
    concurrency: 5,
  });

  dispatchWorker.on("completed", (job, result) => {
    console.log(`Job ${job.id} completed:`, result);
  });

  dispatchWorker.on("failed", (job, error) => {
    console.error(`Job ${job?.id} failed:`, error.message);
  });

  dispatchWorker.on("error", (error) => {
    console.error("Dispatch worker error:", error);
  });

  console.log("Tomato Live dispatch worker is running.");
};

const shutdown = async () => {
  console.log("Shutting down dispatch worker...");

  if (dispatchWorker) {
    await dispatchWorker.close();
  }

  if (redisClient.isOpen) {
    await redisClient.quit();
  }

  await pool.end();

  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

startWorker().catch((error) => {
  console.error("Failed to start dispatch worker:", error);
  process.exit(1);
});
