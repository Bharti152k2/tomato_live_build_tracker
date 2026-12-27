# Tomato Live — Order Dispatch and Live Tracking Backend

A backend system for food-order dispatch, rider allocation, payment verification and real-time delivery tracking.

**Repository:** https://github.com/Bharti152k2/tomato_live_build_tracker

## Technology Stack

- Node.js and Express 5
- PostgreSQL 16 — persistent application data
- Redis 7 — rider geolocation and heartbeat
- BullMQ — asynchronous order dispatch and offer processing
- JWT — authentication and role-based authorization
- Server-Sent Events (SSE) — live customer tracking
- Swagger — API documentation
- Node.js test runner and Supertest — automated tests

## Architecture

The application separates HTTP APIs, dispatch processing, location ingestion and realtime tracking into modules within one deployable backend.

See [ARCHITECTURE.md](ARCHITECTURE.md).

## Implemented Features

- Customer registration and login with JWT.
- Role-based access for customers, restaurants, riders and admins.
- Order creation with idempotency-key support.
- Order status validation and transactional updates.
- Asynchronous rider dispatch through BullMQ.
- Nearby available rider discovery using Redis geolocation.
- Rider offers, acceptance and offer expiry.
- Transactional protection against double assignment.
- Rider capacity reservation and release.
- Payment webhook signature verification and idempotent event handling.
- Rider location updates and online heartbeat.
- SSE-based live order tracking.
- ETA calculation using rider and delivery coordinates.
- Swagger API documentation.
- Evaluation endpoint for creating test actors (when enabled).

## API Endpoints

All endpoints use the `/api` prefix unless stated otherwise.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/api/auth/register` | Customer registration |
| POST | `/api/auth/login` | Login and JWT |
| GET | `/api/auth/profile` | Authenticated profile |
| GET | `/api/auth/admin` | Admin-only test route |
| POST | `/api/orders` | Create order |
| GET | `/api/orders/:id` | Retrieve order |
| POST | `/api/orders/:id/status` | Update order status |
| GET | `/api/orders/:id/tracking` | SSE live tracking |
| POST | `/api/riders/location` | Rider location ingestion |
| GET | `/api/riders/:id/offers` | View rider offers |
| POST | `/api/riders/:id/offers/:offerId/accept` | Accept an offer |
| POST | `/api/payments/webhook` | Payment webhook |
| POST | `/api/eval/actors` | Create evaluation actors |

Interactive API documentation: `/docs`

The evaluation endpoint is disabled unless `ENABLE_EVAL_ENDPOINTS=true`.

## Local Setup

### Prerequisites

- Node.js 20 or later
- npm
- PostgreSQL 16
- Redis 7

### Installation

```bash
git clone https://github.com/Bharti152k2/tomato_live_build_tracker.git
cd tomato_live_build_tracker
npm install
```

Create your local `.env` file using `.env.example` and configure valid database, Redis and secret values.

Apply the database schema:

```bash
psql "$DATABASE_URL" -f src/config/schema.sql
```

Start the API:

```bash
npm run dev
```

Start the dispatch worker in a separate terminal:

```bash
node src/workers/dispatchWorker.js
```

The default API port is `5000`, unless overridden by `PORT`.

Check:

```text
GET http://localhost:5000/health
GET http://localhost:5000/docs
```

## Environment Variables

See `.env.example` for the required configuration keys. Never commit real credentials or secrets.

## Test Execution

Run:

```bash
npm test
```

Previously verified local test result: **17 passing tests**.

Test coverage includes order state transitions, payment webhook handling, order status APIs and dispatch race/concurrency protection.

Run the test suite again before submission and update this result if it changes.

## Test Logins

Use the evaluation/test actors or register users through the API.

Add verified test credentials here before submission. Do not publish production credentials or real user passwords.

| Role | Email | Password |
|---|---|---|
| Customer | [verified test email] | [verified test password] |
| Restaurant | [verified test email] | [verified test password] |
| Rider | [verified test email] | [verified test password] |
| Admin | [verified test email] | [verified test password] |

## Feature Status and Limitations

- Core order, dispatch, offer, payment and tracking flows: implemented.
- Concurrency protection: tested.
- ETA: straight-line distance estimate using the configured average rider speed; it is not a road-routing or traffic-aware prediction.
- Rider location ingestion: endpoint implemented; verify the client ping interval against the required five seconds.
- Large-scale simulation of 200 orders and 100 moving riders: not yet verified.
- Rate limiting: not yet verified.
- Public deployment and availability: pending deployment verification.

## AI Usage Log

ChatGPT was used as a development assistant for:
- Understanding requirements and breaking down implementation tasks.
- Debugging and reviewing code.
- Designing and validating test scenarios.
- Preparing project documentation.

The developer implemented, ran and tested the project locally and is responsible for understanding the submitted code.

## Security

- `.env` is excluded from Git.
- Use strong, unique secrets in deployment.
- Never expose JWTs, database credentials or webhook secrets.
- Use HTTPS for public deployment.
- Disable evaluation endpoints in production unless specifically required.

## License

ISC
