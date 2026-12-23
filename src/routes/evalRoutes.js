const express = require("express");
const router = express.Router();
const { body } = require("express-validator");

const validateRequest = require("../middleware/validateRequest");
const { createTestActors } = require("../controllers/evalController");

const evalEnabled = (req, res, next) => {
  if (process.env.ENABLE_EVAL_ENDPOINTS !== "true") {
    return res.status(404).json({
      status: "error",
      message: "Route not found",
      errors: [],
    });
  }

  next();
};

router.post(
  "/actors",
  evalEnabled,
  [
    body("riders")
      .isInt({ min: 0 })
      .withMessage("Riders must be a non-negative integer")
      .toInt(),
    body("restaurants")
      .isInt({ min: 0 })
      .withMessage("Restaurants must be a non-negative integer")
      .toInt(),
    body("customers")
      .isInt({ min: 0 })
      .withMessage("Customers must be a non-negative integer")
      .toInt(),
    body("near.lat")
      .isFloat({ min: -90, max: 90 })
      .withMessage("Latitude must be between -90 and 90")
      .toFloat(),
    body("near.lng")
      .isFloat({ min: -180, max: 180 })
      .withMessage("Longitude must be between -180 and 180")
      .toFloat(),
    body("rider_capacity")
      .isInt({ min: 1 })
      .withMessage("Rider capacity must be a positive integer")
      .toInt(),
  ],
  validateRequest,
  createTestActors,
);

module.exports = router;
