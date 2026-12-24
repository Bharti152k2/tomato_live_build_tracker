// const errorMiddleware = (err, req, res, next) => {
//   console.error("API Error:", err);

//   const statusCode = err.statusCode;

//   return res.status(statusCode).json({
//     status: "error",
//     message: statusCode >= 500 ? "Internal server error" : err.message,
//     errors: [],
//   });
// };

// module.exports = errorMiddleware;

const errorMiddleware = (err, req, res, next) => {
  console.error("API Error:", err);

  const statusCode =
    Number.isInteger(err.statusCode) &&
    err.statusCode >= 400 &&
    err.statusCode <= 599
      ? err.statusCode
      : 500;

  return res.status(statusCode).json({
    status: "error",
    message:
      statusCode >= 500
        ? "Internal server error"
        : err.message || "Request failed",
    errors: [],
  });
};

module.exports = errorMiddleware;
