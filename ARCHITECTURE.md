# Tomato Live — Architecture

## 1. Overview

Tomato Live is a modular backend for order management, asynchronous rider dispatch, location ingestion and live delivery tracking.

The application is organized as one deployable Node.js service with a separate asynchronous worker process.

## 2. High-Level Architecture

```mermaid
flowchart TD
    Customer[Customer Client]
    Rider[Rider Client]
    API[Express API]
    DB[(PostgreSQL)]
    Redis[(Redis GEO and Heartbeats)]
    Queue[BullMQ Dispatch Queue]
    Worker[Dispatch Worker]
    Tracking[SSE Tracking Gateway]

    Customer --> API
    Rider --> API
    API --> DB
    API --> Redis
    API --> Queue
    Queue --> Worker
    Worker --> DB
    Worker --> Redis
    Customer --> Tracking
    Tracking --> DB
    Tracking --> Redis
    Rider --> API
```

## 3. Main Modules

- `src/server.js`: Express application, middleware, route registration and startup.
- `src/routes/`: Authentication, order, rider, payment and evaluation routes.
- `src/controllers/`: HTTP request handling.
- `src/services/`: Dispatch, rider location, offer expiry and ETA business logic.
- `src/config/`: PostgreSQL, Redis, BullMQ, schema and Swagger configuration.
- `src/workers/dispatchWorker.js`: Background dispatch job processing.
- `src/middleware/`: Authentication, role authorization, validation and error handling.

## 4. Order Dispatch Flow

1. A customer creates an order through the Order API.
2. The API validates the request and uses an idempotency key to prevent duplicate order creation.
3. Order status changes are validated and persisted.
4. When an order becomes ready, a dispatch job is added to the BullMQ queue.
5. The background worker processes the job independently of the HTTP request.
6. Nearby available riders are discovered using Redis geolocation and availability checks.
7. An offer is created for an eligible rider.
8. The rider can accept the offer before its expiry.
9. Database transaction and row locking protect assignment from concurrent acceptance.
10. Capacity is reserved and released as the delivery progresses.

## 5. Live Location and Tracking

- Riders submit latitude and longitude through the rider location endpoint.
- Redis GEO stores rider coordinates.
- Redis heartbeat keys represent rider online status and expire when updates stop.
- Customers connect to the authenticated order tracking SSE endpoint.
- The tracking controller periodically reads rider location and order destination.
- Location, rider online/offline state and ETA events are sent to the customer.

## 6. Data Model

The PostgreSQL schema is defined in `src/config/schema.sql`.

Core entities include:

- `users`: application actors and their roles.
- `orders`: customer orders, status, delivery coordinates and rider assignment.
- `offers`: rider dispatch offers, expiry and acceptance state.
- `payment_events`: records used for idempotent payment webhook processing.

Redis stores transient geospatial rider coordinates and heartbeat information.

## 7. Reliability and Consistency

### Idempotent order creation

An idempotency key and request hash are used to avoid duplicate order creation on retries.

### Order state transitions

Order status changes are validated. Transactional row locking protects updates that must not conflict.

### Dispatch outside HTTP requests

BullMQ decouples dispatch processing from order API response time.

### Concurrent offer acceptance

Database transactions and row-level locks prevent two riders from successfully accepting the same order.

### Payment webhook idempotency

Webhook signature verification and payment event tracking prevent duplicate event processing.

### Rider availability

Location heartbeats expire, allowing stale rider locations to be treated as offline.

## 8. ETA Trade-off

ETA is calculated using the Haversine distance between the rider and delivery destination and a configurable average rider speed.

This provides a lightweight estimate without an external maps provider. It does not account for actual road distance, traffic or route restrictions.

## 9. Scaling Considerations

For higher traffic and production deployment:

- Run multiple API instances behind a load balancer.
- Scale dispatch workers independently.
- Use managed PostgreSQL and Redis with appropriate availability configuration.
- Monitor queue backlog, worker failures and offer expiry.
- Add observability, rate limiting and load testing.
- Use a road-routing provider if traffic-aware ETA is required.

## 10. Deployment

The API and worker are separate processes and share PostgreSQL and Redis.

Deployment must keep the API, worker and backing services available independently. Public deployment and long-running availability must be verified before submission.
