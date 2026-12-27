# Tomato Live — Order Dispatch and Live Tracking Backend

A backend system for food-order management, asynchronous rider dispatch, payment verification and real-time delivery tracking.

**Repository:** https://github.com/Bharti152k2/tomato_live_build_tracker

## 1. Project Overview

Tomato Live is a backend application designed to manage food delivery operations in a single city.

The system handles order creation, payment verification, restaurant status updates, nearby rider discovery, delivery assignment and live order tracking.

The dispatch process runs asynchronously so that order requests are not blocked while riders are being located and assigned.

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
| Node.js Test Runner | Automated tests |

## 3. Architecture

The application separates its major responsibilities into independent modules within one deployable backend.

- **Order API:** Handles order creation, retrieval and status transitions.
- **Dispatch Worker:** Processes dispatch jobs asynchronously using BullMQ.
- **Rider Location Service:** Stores rider coordinates using Redis GEO and tracks rider heartbeat.
- **Offer Management:** Creates rider offers, handles acceptance and manages offer expiry.
- **Payment Service:** Verifies signed payment webhooks and prevents duplicate event processing.
- **Realtime Tracking:** Streams rider location and ETA updates to customers using SSE.
- **Customer Support:** Retrieves actual order and rider information to answer customer questions.

The architecture is modular while keeping deployment straightforward.

See [ARCHITECTURE.md](ARCHITECTURE.md) for additional details.

## 4. Implemented Features

### Authentication and Authorization
- Customer registration and login.
- JWT-based authentication.
- Role-based access for customers, restaurants, riders and admins.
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
| GET | `/api/orders/:id/track` | Subscribe to live order tracking using SSE |

Order creation requires an `Idempotency-Key` header to prevent duplicate orders.

### 5.3 Rider APIs

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/riders/:id/location` | Update rider location |
| GET | `/api/riders/:id/offers` | Retrieve rider offers |
| POST | `/api/riders/:id/offers/:offerId/accept` | Accept a delivery offer |

### 5.4 Payment APIs

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/payments/webhook` | Verify and process payment webhook events |

The payment webhook validates the HMAC signature and processes events idempotently.

### 5.5 Customer Support APIs

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/support/ask` | Answer questions about order location and delivery delays |

**Supported questions:**
- Where is my order?
- Why is my order late?
- What is the current status of my order?

**Implementation details:**
- Retrieves actual order details from PostgreSQL.
- Reads order status history from `order_events`.
- Checks assigned rider availability and location through Redis.
- Restricts customers to their own orders.
- Uses deterministic intent classification and database-backed responses.

The current implementation does not require an external LLM API key and should not be considered an LLM-powered conversational assistant.

**Example request:**

```json
{
  "order_id": "YOUR_ORDER_UUID",
  "question": "Where is my order?"
}
```

### 5.6 Evaluation APIs

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/eval/actors` | Create evaluation customers, restaurants and riders |

The evaluation endpoint is controlled by the `ENABLE_EVAL_ENDPOINTS` environment variable.

### Interactive API Documentation

Swagger documentation is available at:

`/docs`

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

Configure the database connection, Redis connection and required application secrets.

Never commit real credentials or secrets.

### Initialize the Database

Apply the schema:

```bash
psql "$DATABASE_URL" -f src/config/schema.sql
```

### Start the Application

Use the configured project start command:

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

```text
GET http://localhost:5000/health
```

Swagger documentation:

```text
http://localhost:5000/docs
```

## 8. Environment Variables

The application uses environment variables for configuration.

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

The test suite has been executed successfully during development.

Testing includes:

- Order state machine transitions.
- Order status API behavior.
- Payment webhook verification.
- Idempotent webhook handling.
- Concurrent offer acceptance.
- Protection against double assignment.

## 10. Feature Status and Limitations

- Core authentication, order management, dispatch, payment and tracking functionality has been implemented.
- Database transaction and locking mechanisms protect critical order and offer operations.
- ETA uses straight-line geographic distance and configured average rider speed. It is not a road-routing or traffic-aware prediction.
- Rider location ingestion and heartbeat are implemented.
- Customer support uses deterministic, database-backed intent handling rather than an external LLM.
- Large-scale simulation of 200 orders and 100 moving riders has not been independently verified.
- Production deployment and external availability should be verified against the submitted live URL.

## 11. AI Usage Disclosure

ChatGPT was used as a development assistant for:

- Understanding and breaking down project requirements.
- Debugging and reviewing implementation.
- Discussing backend architecture and concurrency.
- Preparing and reviewing test scenarios.
- Improving project documentation.

The developer ran the application, implemented changes, tested functionality and is responsible for understanding the submitted code.

## 12. Security Considerations

- Environment files and credentials must not be committed to Git.
- Use strong and unique secrets.
- Protect all authenticated endpoints using JWT.
- Validate incoming request data.
- Verify payment webhook signatures.
- Restrict customer access to their own orders.
- Use HTTPS for public deployments.
- Keep evaluation endpoints disabled unless required for assessment.

## 13. License

ISC
