const swaggerJsdoc = require("swagger-jsdoc");

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Tomato Live API",
      version: "1.0.0",
      description:
        "API documentation for Tomato Live order dispatch and live tracking backend",
    },
    servers: [
      {
        url: "https://tomato-live-tracker-api.onrender.com",
        description: "Production development server",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
    },
    tags: [
      {
        name: "Authentication",
        description: "User registration and login",
      },
      {
        name: "Authorization",
        description: "JWT authentication and role-based access",
      },
    ],
  },
  apis: ["./src/routes/*.js", "./src/server.js"],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
