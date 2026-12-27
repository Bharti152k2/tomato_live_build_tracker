require("dotenv").config();
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../src/config/database");
const dispatchQueue = require("../src/config/dispatchQueue");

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

const canTransition = (currentStatus, nextStatus, role) => {
  const allowedRoles = transitions[currentStatus]?.[nextStatus];

  return allowedRoles ? allowedRoles.includes(role) : false;
};

test("Restaurant can accept a placed order", () => {
  assert.equal(canTransition("PLACED", "ACCEPTED", "restaurant"), true);
});

test("Restaurant can mark an accepted order as ready", () => {
  assert.equal(canTransition("ACCEPTED", "READY", "restaurant"), true);
});

test("Rider can pick up a ready order", () => {
  assert.equal(canTransition("READY", "PICKED_UP", "rider"), true);
});

test("Rider can deliver a picked-up order", () => {
  assert.equal(canTransition("PICKED_UP", "DELIVERED", "rider"), true);
});

test("Customer cannot accept an order", () => {
  assert.equal(canTransition("PLACED", "ACCEPTED", "customer"), false);
});

test("Order cannot move directly from PLACED to DELIVERED", () => {
  assert.equal(canTransition("PLACED", "DELIVERED", "rider"), false);
});

test("Delivered order cannot move to another status", () => {
  assert.equal(canTransition("DELIVERED", "PLACED", "admin"), false);
});
after(async () => {
  await dispatchQueue.close();
  await pool.end();
});
