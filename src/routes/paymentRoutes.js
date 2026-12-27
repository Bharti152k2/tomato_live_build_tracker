const express = require("express");
const router = express.Router();

const { paymentWebhook } = require("../controllers/paymentController");

/**
 * @swagger
 * tags:
 *   name: Payments
 *   description: Payment webhook processing
 */

/**
 * @swagger
 * /api/payments/webhook:
 *   post:
 *     summary: Process a successful payment webhook
 *     description: >
 *       Accepts payment.succeeded events. Requires an X-Signature header
 *       containing t (Unix timestamp) and v1 (HMAC-SHA256 signature).
 *       The signature is calculated using the configured webhook secret
 *       and the raw request body. Requests older or newer than 5 minutes
 *       are rejected.
 *     tags: [Payments]
 *     parameters:
 *       - in: header
 *         name: X-Signature
 *         required: true
 *         schema:
 *           type: string
 *         description: "Signature format: t=UNIX_TIMESTAMP,v1=64_CHARACTER_HEX_SIGNATURE"
 *         example: "t=1760000000,v1=replace_with_generated_signature"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - id
 *               - type
 *               - data
 *             properties:
 *               id:
 *                 type: string
 *                 description: Unique payment event ID
 *               type:
 *                 type: string
 *                 enum: [payment.succeeded]
 *               data:
 *                 type: object
 *                 required:
 *                   - order_id
 *                   - amount
 *                 properties:
 *                   order_id:
 *                     type: string
 *                     format: uuid
 *                   amount:
 *                     type: number
 *                     minimum: 0
 *                     description: Payment amount, which must match the order total
 *           example:
 *             id: "evt_example_123"
 *             type: "payment.succeeded"
 *             data:
 *               order_id: "00000000-0000-4000-8000-000000000001"
 *               amount: 499
 *     responses:
 *       200:
 *         description: Payment recorded successfully
 *       400:
 *         description: Missing signature, invalid payload, or amount mismatch
 *       401:
 *         description: Invalid signature or expired timestamp
 *       404:
 *         description: Order not found
 *       409:
 *         description: Duplicate webhook event or order already paid
 *       500:
 *         description: Internal server error
 */
router.post("/webhook", paymentWebhook);

module.exports = router;
