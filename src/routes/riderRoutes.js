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

// Rider location updates
router.post(
  "/location",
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

// View rider's pending offers
router.get(
  "/:id/offers",
  authenticateToken,
  authorizeRoles("rider"),
  getOffers,
);

// Accept an offer
router.post(
  "/:id/offers/:offerId/accept",
  authenticateToken,
  authorizeRoles("rider"),
  acceptOffer,
);

module.exports = router;
