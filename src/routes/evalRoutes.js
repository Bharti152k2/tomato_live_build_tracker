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

/**
 * @swagger
 * tags:
 *   name: Evaluation
 *   description: Test actor creation for assessment evaluation
 */

/**
 * @swagger
 * /api/eval/actors:
 *   post:
 *     summary: Create test customers, restaurants and riders
 *     description: >
 *       Creates test actors and returns their IDs and JWT tokens.
 *       Available only when ENABLE_EVAL_ENDPOINTS is set to true.
 *     tags: [Evaluation]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - riders
 *               - restaurants
 *               - customers
 *               - near
 *               - rider_capacity
 *             properties:
 *               riders:
 *                 type: integer
 *                 minimum: 0
 *               restaurants:
 *                 type: integer
 *                 minimum: 0
 *               customers:
 *                 type: integer
 *                 minimum: 0
 *               near:
 *                 type: object
 *                 required: [lat, lng]
 *                 properties:
 *                   lat:
 *                     type: number
 *                     minimum: -90
 *                     maximum: 90
 *                   lng:
 *                     type: number
 *                     minimum: -180
 *                     maximum: 180
 *               rider_capacity:
 *                 type: integer
 *                 minimum: 1
 *           example:
 *             riders: 2
 *             restaurants: 1
 *             customers: 2
 *             near:
 *               lat: 17.385
 *               lng: 78.4867
 *             rider_capacity: 3
 *     responses:
 *       201:
 *         description: Test actors created successfully, with IDs and JWT tokens
 *       400:
 *         description: Invalid request data
 *       404:
 *         description: Evaluation endpoint is disabled
 *       500:
 *         description: Internal server error
 */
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
