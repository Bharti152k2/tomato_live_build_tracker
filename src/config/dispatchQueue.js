const { Queue } = require("bullmq");
const connection = require("./bullmqConnection");

const dispatchQueue = new Queue("order-dispatch", {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 1000,
    },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  },
});

module.exports = dispatchQueue;
