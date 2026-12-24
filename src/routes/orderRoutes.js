const express = require("express");
const router = express.Router();

const {
  authenticateToken,
  authorizeRoles,
} = require("../middleware/authMiddleware");

const {
  createOrder,
  getOrder,
  updateOrderStatus,
} = require("../controllers/orderController");

router.post("/", authenticateToken, authorizeRoles("customer"), createOrder);

router.get(
  "/:id",
  authenticateToken,
  authorizeRoles("customer", "restaurant", "rider", "admin"),
  getOrder,
);

router.post(
  "/:id/status",
  authenticateToken,
  authorizeRoles("customer", "restaurant", "rider", "admin"),
  updateOrderStatus,
);

module.exports = router;
