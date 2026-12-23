const express = require("express");
const router = express.Router();

const {
  authenticateToken,
  authorizeRoles,
} = require("../middleware/authMiddleware");
const { createOrder } = require("../controllers/orderController");

router.post("/", authenticateToken, authorizeRoles("customer"), createOrder);

module.exports = router;
