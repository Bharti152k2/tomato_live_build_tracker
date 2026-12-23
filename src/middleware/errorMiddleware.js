const errorMiddleware = (err, req, res, next) => {
  console.error("API Error:", err);

  const statusCode = err.statusCode;

  return res.status(statusCode).json({
    status: "error",
    message: statusCode >= 500 ? "Internal server error" : err.message,
    errors: [],
  });
};

module.exports = errorMiddleware;
