# Tomato Live — Order Dispatch and Live Tracking Backend

A backend system for food-order management, asynchronous rider dispatch, payment verification, and real-time delivery tracking.

**Repository:** https://github.com/Bharti152k2/tomato_live_build_tracker

**Live API:** https://tomato-live-tracker-api.onrender.com

**API Documentation:** https://tomato-live-tracker-api.onrender.com/docs

## 1. Project Overview

Tomato Live is a backend application designed to manage food delivery operations in a single city.

The system handles order creation, payment verification, restaurant status updates, nearby rider discovery, delivery assignment, and live order tracking.

The dispatch process runs asynchronously so that order requests are not blocked while riders are being located and assigned.

The application uses a modular architecture within a single deployable backend.

## 2. Technology Stack

| Technology | Purpose |
|---|---|
| Node.js | Backend runtime |
| Express 5 | REST API framework |
| PostgreSQL 16 | Persistent application data |
| Redis 7 | Rider geolocation and heartbeat |
| BullMQ | Asynchronous dispatch queue |
| JWT | Authentication and authorization |
| Server-Sent Events | Live order tracking |
| Swagger | API documentation |
| Supertest | HTTP integration testing |
| Node.js Test Runner | Automated testing |

## 3. Architecture

The application separates its major responsibilities into independent modules.

- **Order API:** Handles order creation, retrieval, and status transitions.
- **Dispatch Worker:** Processes dispatch jobs asynchronously using BullMQ.
- **Rider Location Service:** Stores rider coordinates using Redis GEO and tracks rider heartbeat.
- **Offer Management:** Creates rider offers, handles acceptance, and manages offer expiry.
- **Payment Service:** Verifies signed payment webhooks and prevents duplicate event processing.
- **Realtime Tracking:** Provides customer tracking through Server-Sent Events.
- **Customer Support:** Retrieves actual order and rider information to answer customer questions.

See [ARCHITECTURE.md](ARCHITECTURE.md) for additional details.

## 4. Implemented Features

### Authentication and Authorization

- Customer registration and login.
- JWT-based authentication.
- Role-based access for customers, restaurants, riders, and admins.
- Protected API routes.

### Order Management

- Order creation with `Idempotency-Key` support.
- Duplicate request protection using request hashing.
- Order retrieval and status updates.
- Validated order state transitions.
- Transactional order updates and status history.

### Rider Dispatch

- Asynchronous dispatch using BullMQ.
- Nearby rider discovery using Redis GEO.
- Rider availability and capacity checks.
- Time-limited rider offers.
- Offer acceptance and expiry handling.
- Database transaction and locking protection against double assignment.

### Rider Location and Tracking

- Rider location ingestion.
- Redis GEO-based location storage.
- Rider heartbeat with a 60-second expiry.
- Customer tracking using Server-Sent Events.
- ETA calculation based on rider and delivery coordinates.

### Payment Processing

- Signed payment webhook verification using HMAC-SHA256.
- Timestamp validation.
- Duplicate webhook event protection.
- Payment confirmation before restaurant acceptance.

### Customer Support

- `POST /api/support/ask` for order-related questions.
- Retrieves actual order information from PostgreSQL.
- Uses order status history and rider location information where available.
- Supports questions about order status, location, and delivery delays.
- Uses deterministic intent classification and database-backed responses.

The current implementation does not require an external LLM API key and should not be considered an LLM-powered conversational assistant.

## 5. API Documentation

All API endpoints use the `/api` prefix unless stated otherwise.

### 5.1 Authentication APIs

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register a customer |
| POST | `/api/auth/login` | Authenticate and receive a JWT |
| GET | `/api/auth/profile` | Retrieve authenticated user profile |
| GET | `/api/auth/admin` | Access admin-only test route |

### 5.2 Customer Order APIs

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/orders` | Create an order |
| GET | `/api/orders/:id` | Retrieve order details |
| POST | `/api/orders/:id/status` | Update order status |
| GET | `/api/orders/:id/track` | Subscribe to live tracking using SSE |

Order creation requires an `Idempotency-Key` header to prevent duplicate orders.

### 5.3 Rider APIs

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/riders/:id/location` | Update rider location |
| GET | `/api/riders/:id/offers` | Retrieve rider offers |
| POST | `/api/riders/:id/offers/:offerId/accept` | Accept a delivery offer |

### 5.4 Payment API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/payments/webhook` | Verify and process payment webhook events |

The payment webhook validates HMAC signatures and processes events with duplicate-event protection.

### 5.5 Customer Support API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/support/ask` | Answer questions about order status and delivery delays |

Example request:

```json
{
  "order_id": "YOUR_ORDER_UUID",
  "question": "Where is my order?"
}
```

### 5.6 Evaluation API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/eval/actors` | Create evaluation customers, restaurants, and riders |

The evaluation endpoint is controlled by the `ENABLE_EVAL_ENDPOINTS` environment variable.

### Interactive API Documentation

Swagger documentation:

https://tomato-live-tracker-api.onrender.com/docs

For local development:

`http://localhost:5000/docs`

## 6. Order Lifecycle

The supported order lifecycle is:

`PLACED → ACCEPTED → READY → PICKED_UP → DELIVERED`

Orders can also be cancelled where the applicable state transition permits it.

The application validates transitions and permissions before updating an order.

## 7. Local Setup

### Prerequisites

- Node.js 20 or later
- npm
- PostgreSQL 16
- Redis 7

### Clone the Repository

```bash
git clone https://github.com/Bharti152k2/tomato_live_build_tracker.git

cd tomato_live_build_tracker
```

### Install Dependencies

```bash
npm install
```

### Configure Environment Variables

Create a `.env` file using `.env.example`.

Configure the database connection, Redis connection, JWT secret, and payment webhook secret.

Never commit real credentials or secrets to Git.

### Initialize the Database

```bash
psql "$DATABASE_URL" -f src/config/schema.sql
```

### Start the Application

```bash
npm start
```

For development, if the development script is configured:

```bash
npm run dev
```

The default API port is `5000`, unless overridden by `PORT`.

### Verify the Application

Health check:

`http://localhost:5000/health`

Swagger documentation:

`http://localhost:5000/docs`

## 8. Environment Variables

| Variable | Purpose |
|---|---|
| `PORT` | API port |
| `DATABASE_URL` | PostgreSQL connection |
| `REDIS_URL` | Redis connection |
| `JWT_SECRET` | JWT signing secret |
| `JWT_EXPIRES_IN` | JWT expiration |
| `PAYMENT_WEBHOOK_SECRET` | Payment webhook signature verification |
| `ENABLE_EVAL_ENDPOINTS` | Enable or disable evaluation routes |
| `OFFER_TIMEOUT_SECONDS` | Rider offer expiry duration |
| `AVERAGE_RIDER_SPEED_KMPH` | Average speed used for ETA estimation |
| `NODE_ENV` | Application environment |

Refer to `.env.example` for the configuration template.

## 9. Testing

Run the automated test suite:

```bash
npm test
```

**Latest test execution: 17 tests passed, 0 failed.**

Testing includes:

- Order state machine transitions.
- Order status API behavior.
- Payment webhook signature verification.
- Idempotent webhook handling.
- Concurrent offer acceptance.
- Protection against double assignment.

### Load Simulation (G2)

The project includes a load simulator at `scripts/loadSimulator.js`.

The simulation creates test actors, generates orders, processes payment webhooks, triggers asynchronous dispatch, accepts rider offers, and completes deliveries.

**Simulation configuration:**

| Parameter | Value |
|---|---:|
| Riders | 100 |
| Rider capacity | 2 |
| Customers | 200 |
| Restaurants | 2 |
| Orders | 200 |
| Rider location update interval | 5 seconds |

**Simulation results:**

| Metric | Result |
|---|---:|
| Orders created | 200 |
| Offers accepted | 200 |
| Orders delivered | 200 |
| Rider location updates | 2,100 |
| Order creation failures | 0 |
| Offer processing errors | 0 |
| Undelivered orders | 0 |

All 200 orders were successfully delivered during the recorded simulation run.

Run the simulator:

```bash
node scripts/loadSimulator.js
```

Configure `BASE_URL` and `PAYMENT_WEBHOOK_SECRET` in the local environment before running the simulator against a deployed instance.

**Note:** The simulator creates persistent test records in the configured database. Use a test environment when possible.

## 10. Feature Status and Limitations

- Core authentication, order management, dispatch, payment, and tracking functionality has been implemented.
- Database transactions and locking mechanisms protect critical order and offer operations.
- A 200-order simulation with 100 moving riders completed successfully.
- The separate 300-orders-in-2-minutes evaluation benchmark has not been independently verified.
- ETA uses straight-line geographic distance and configured average rider speed. It is not a road-routing or traffic-aware prediction.
- Customer support uses deterministic, database-backed intent handling rather than an external LLM.
- Free-tier deployment availability and performance may vary.

## 11. AI Usage Disclosure

ChatGPT was used as a development assistant for:

- Understanding and breaking down project requirements.
- Debugging and reviewing implementation.
- Discussing backend architecture and concurrency.
- Preparing and reviewing test scenarios.
- Improving project documentation.

The developer ran the application, implemented changes, tested functionality, and is responsible for understanding the submitted code.

## 12. Security Considerations

- Environment files and credentials must not be committed to Git.
- Use strong and unique secrets.
- Protect authenticated endpoints using JWT.
- Validate incoming request data.
- Verify payment webhook signatures.
- Restrict customer access to their own orders.
- Use HTTPS for public deployments.
- Keep evaluation endpoints disabled unless required for assessment.

## 13. License

ISC