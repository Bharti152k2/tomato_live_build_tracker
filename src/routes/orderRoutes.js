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

const { streamOrderTracking } = require("../controllers/trackingController");

/**
 * @swagger
 * tags:
 *   name: Orders
 *   description: Order creation, status management and tracking
 */

/**
 * @swagger
 * /api/orders:
 *   post:
 *     summary: Create a new order
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: header
 *         name: Idempotency-Key
 *         required: true
 *         schema:
 *           type: string
 *         description: Unique key for preventing duplicate orders
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - restaurant_id
 *               - items
 *               - total
 *               - drop_lat
 *               - drop_lng
 *             properties:
 *               restaurant_id:
 *                 type: string
 *                 format: uuid
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *               total:
 *                 type: number
 *                 example: 250
 *               drop_lat:
 *                 type: number
 *                 example: 17.385
 *               drop_lng:
 *                 type: number
 *                 example: 78.4867
 *     responses:
 *       201:
 *         description: Order created successfully
 *       200:
 *         description: Existing idempotent order returned
 *       400:
 *         description: Idempotency-Key header is required
 *       409:
 *         description: Idempotency key reused with a different request
 */
router.post("/", authenticateToken, authorizeRoles("customer"), createOrder);

/**
 * @swagger
 * /api/orders/{id}:
 *   get:
 *     summary: Get order details
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Order retrieved successfully
 *       403:
 *         description: Access denied
 *       404:
 *         description: Order not found
 */
router.get(
  "/:id",
  authenticateToken,
  authorizeRoles("customer", "restaurant", "rider", "admin"),
  getOrder,
);

/**
 * @swagger
 * /api/orders/{id}/status:
 *   post:
 *     summary: Update order status
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum:
 *                   - PLACED
 *                   - ACCEPTED
 *                   - READY
 *                   - PICKED_UP
 *                   - DELIVERED
 *                   - CANCELLED
 *     responses:
 *       200:
 *         description: Order status updated
 *       400:
 *         description: Invalid status transition
 *       402:
 *         description: Payment required before acceptance
 *       403:
 *         description: Access denied
 *       404:
 *         description: Order not found
 */
router.post(
  "/:id/status",
  authenticateToken,
  authorizeRoles("customer", "restaurant", "rider", "admin"),
  updateOrderStatus,
);

/**
 * @swagger
 * /api/orders/{id}/tracking:
 *   get:
 *     summary: Stream live order tracking using Server-Sent Events
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Live tracking event stream
 *         content:
 *           text/event-stream:
 *             schema:
 *               type: string
 *       403:
 *         description: Access denied
 */
router.get(
  "/:id/tracking",
  authenticateToken,
  authorizeRoles("customer"),
  streamOrderTracking,
);

module.exports = router;
