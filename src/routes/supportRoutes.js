const express = require("express");
const { body } = require("express-validator");

const {
  authenticateToken,
  authorizeRoles,
} = require("../middleware/authMiddleware");

const validateRequest = require("../middleware/validateRequest");
const { askSupport } = require("../controllers/supportController");

const router = express.Router();

/**
 * @swagger
 * /api/support/ask:
 *   post:
 *     summary: Ask support about an order's location or delay
 *     tags: [Customer Support]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - order_id
 *               - question
 *             properties:
 *               order_id:
 *                 type: string
 *                 format: uuid
 *                 example: "a98ee000-0000-0000-0000-000000000000"
 *               question:
 *                 type: string
 *                 example: "Where is my order?"
 *     responses:
 *       200:
 *         description: Support answer based on actual order data
 *       400:
 *         description: Invalid question or request
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Customer role required
 *       404:
 *         description: Order not found
 */

router.post(
  "/ask",
  authenticateToken,
  authorizeRoles("customer"),
  [
    body("order_id").isUUID().withMessage("A valid order_id is required"),

    body("question")
      .trim()
      .notEmpty()
      .withMessage("Question is required")
      .isLength({ min: 3, max: 500 })
      .withMessage("Question must be between 3 and 500 characters"),
  ],
  validateRequest,
  askSupport,
);

module.exports = router;
