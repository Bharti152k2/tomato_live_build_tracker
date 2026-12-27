require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const cors = require("cors");

// Database connections
const pool = require("./config/database");
const redisClient = require("./config/redis");

// Routes and middleware
const authRoutes = require("./routes/authRoutes");
const evalRoutes = require("./routes/evalRoutes");
const orderRoutes = require("./routes/orderRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const riderRoutes = require("./routes/riderRoutes");
const supportRoutes = require("./routes/supportRoutes");
const {
  authenticateToken,
  authorizeRoles,
} = require("./middleware/authMiddleware");
const errorMiddleware = require("./middleware/errorMiddleware");
const swaggerUi = require("swagger-ui-express");
const swaggerSpec = require("./config/swagger");
const app = express();

// ==============================
// Global Middleware
// ==============================

app.use(helmet());
app.use(cors());
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = Buffer.from(buf);
    },
  }),
);
app.use("/api/eval", evalRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/riders", riderRoutes);
app.use("/api/support", supportRoutes);
// ==============================
// Swagger documentation
// ==============================
app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
// ==============================
// Health Check
// ==============================

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "success",
    message: "Tomato Live API is running",
  });
});

// ==============================
// API Routes
// ==============================

app.use("/api/auth", authRoutes);
/**
 * @swagger
 * /api/auth/profile:
 *   get:
 *     summary: Get authenticated user profile
 *     tags: [Authorization]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authenticated user profile
 *       401:
 *         description: Missing or invalid token
 */
// Temporary authentication test routes
app.get("/api/auth/profile", authenticateToken, (req, res) => {
  res.status(200).json({
    status: "success",
    user: req.user,
  });
});
/**
 * @swagger
 * /api/auth/admin:
 *   get:
 *     summary: Access admin-only resource
 *     tags: [Authorization]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Admin access granted
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 */
app.get(
  "/api/auth/admin",
  authenticateToken,
  authorizeRoles("admin"),
  (req, res) => {
    res.status(200).json({
      status: "success",
      message: "Welcome, Admin!",
    });
  },
);

// ==============================
// 404 Handler
// ==============================

app.use((req, res) => {
  res.status(404).json({
    status: "error",
    message: "Route not found",
    errors: [],
  });
});

// ==============================
// Centralized Error Handler
// Must be registered last
// ==============================

app.use(errorMiddleware);

// ==============================
// Server Startup
// ==============================

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await pool.query("SELECT 1");
    console.log("PostgreSQL connection established");

    await redisClient.connect();
    console.log("Redis connection established");

    app.listen(PORT, () => {
      console.log(`Tomato Live server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);

    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = app;
