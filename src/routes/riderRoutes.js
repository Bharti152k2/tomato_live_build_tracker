const express = require("express");
const { body } = require("express-validator");

const {
  updateLocation,
  getOffers,
  acceptOffer,
} = require("../controllers/riderController");

const validateRequest = require("../middleware/validateRequest");

const {
  authenticateToken,
  authorizeRoles,
} = require("../middleware/authMiddleware");

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Riders
 *   description: Rider location, dispatch offers and offer acceptance
 */

/**
 * @swagger
 * /api/riders/{id}/offers:
 *   get:
 *     summary: Get rider's pending dispatch offers
 *     tags: [Riders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Rider user ID
 *     responses:
 *       200:
 *         description: Rider offers retrieved
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Rider role required
 */
router.get(
  "/:id/offers",
  authenticateToken,
  authorizeRoles("rider"),
  getOffers,
);

/**
 * @swagger
 * /api/riders/{id}/offers/{offerId}/accept:
 *   post:
 *     summary: Accept a dispatch offer
 *     tags: [Riders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Rider user ID
 *       - in: path
 *         name: offerId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Dispatch offer ID
 *     responses:
 *       200:
 *         description: Offer accepted successfully
 *       400:
 *         description: Offer is no longer available
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Rider role required
 *       404:
 *         description: Offer not found
 */
router.post(
  "/:id/offers/:offerId/accept",
  authenticateToken,
  authorizeRoles("rider"),
  acceptOffer,
);

/**
 * @swagger
 * /api/riders/{id}/location:
 *   post:
 *     summary: Update rider GPS location
 *     tags: [Riders]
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
 *             required: [lat, lng]
 *             properties:
 *               lat:
 *                 type: number
 *                 minimum: -90
 *                 maximum: 90
 *                 example: 17.385
 *               lng:
 *                 type: number
 *                 minimum: -180
 *                 maximum: 180
 *                 example: 78.4867
 *     responses:
 *       200:
 *         description: Rider location updated
 *       403:
 *         description: Access denied
 *       400:
 *         description: Invalid coordinates
 */
router.post(
  "/:id/location",
  authenticateToken,
  authorizeRoles("rider"),
  [
    body("lat")
      .isFloat({ min: -90, max: 90 })
      .withMessage("Latitude must be between -90 and 90"),

    body("lng")
      .isFloat({ min: -180, max: 180 })
      .withMessage("Longitude must be between -180 and 180"),
  ],
  validateRequest,
  updateLocation,
);
module.exports = router;
