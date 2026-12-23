
-- ============================================================
-- TOMATO LIVE - DATABASE SCHEMA
-- PostgreSQL 13+
-- ============================================================

BEGIN;

-- 1. USERS
-- Customers, restaurants, riders and admins share this table.
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    role TEXT NOT NULL
        CHECK (role IN ('customer', 'restaurant', 'rider', 'admin')),

    name TEXT NOT NULL,
    email TEXT UNIQUE,
    password_hash TEXT,

    -- Restaurant pickup or customer delivery coordinates
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
    CHECK (lng IS NULL OR lng BETWEEN -180 AND 180)
);


-- 2. RIDERS
-- Stores rider-specific information.
CREATE TABLE IF NOT EXISTS riders (
    user_id UUID PRIMARY KEY REFERENCES users(id),

    capacity INTEGER NOT NULL DEFAULT 2
        CHECK (capacity > 0),

    active_orders INTEGER NOT NULL DEFAULT 0,

    CHECK (active_orders >= 0 AND active_orders <= capacity)
);


-- 3. ORDERS
CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    customer_id UUID NOT NULL REFERENCES users(id),
    restaurant_id UUID NOT NULL REFERENCES users(id),
    rider_id UUID REFERENCES riders(user_id),

    status TEXT NOT NULL DEFAULT 'PLACED'
        CHECK (status IN (
            'PLACED',
            'ACCEPTED',
            'READY',
            'PICKED_UP',
            'DELIVERED',
            'CANCELLED'
        )),

    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    total NUMERIC(10,2) NOT NULL CHECK (total >= 0),

    drop_lat DOUBLE PRECISION NOT NULL,
    drop_lng DOUBLE PRECISION NOT NULL,

    -- Set only after successful payment confirmation.
    paid_at TIMESTAMPTZ,

    -- Prevents duplicate order creation.
    idempotency_key TEXT NOT NULL,
    request_hash TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (customer_id, idempotency_key),

    CHECK (drop_lat BETWEEN -90 AND 90),
    CHECK (drop_lng BETWEEN -180 AND 180)
);


-- 4. ORDER INDEXES
-- Helps retrieve orders efficiently.
CREATE INDEX IF NOT EXISTS orders_waiting_idx
ON orders (created_at)
WHERE status = 'READY' AND rider_id IS NULL;

CREATE INDEX IF NOT EXISTS orders_customer_idx
ON orders (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS orders_rider_idx
ON orders (rider_id, status);

CREATE INDEX IF NOT EXISTS orders_restaurant_idx
ON orders (restaurant_id, status);


-- 5. ORDER EVENTS
-- Maintains the order status history.
CREATE TABLE IF NOT EXISTS order_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    order_id UUID NOT NULL REFERENCES orders(id),
    status TEXT NOT NULL,
    actor_id UUID REFERENCES users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS order_events_order_idx
ON order_events (order_id, id);


-- 6. DISPATCH OFFERS
-- Records rider offers for orders.
CREATE TABLE IF NOT EXISTS offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL REFERENCES orders(id),
    rider_id UUID NOT NULL REFERENCES riders(user_id),

    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN (
            'PENDING',
            'ACCEPTED',
            'EXPIRED',
            'CANCELLED'
        )),

    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Prevents offering the same order to the same rider twice.
    UNIQUE (order_id, rider_id)
);

-- At most one pending offer per order.
CREATE UNIQUE INDEX IF NOT EXISTS offers_one_pending
ON offers (order_id)
WHERE status = 'PENDING';

-- At most one accepted offer per order.
CREATE UNIQUE INDEX IF NOT EXISTS offers_one_accepted
ON offers (order_id)
WHERE status = 'ACCEPTED';

CREATE INDEX IF NOT EXISTS offers_rider_pending_idx
ON offers (rider_id)
WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS offers_expiry_idx
ON offers (expires_at)
WHERE status = 'PENDING';


-- 7. PAYMENT EVENTS
-- Stores processed payment webhook events.
-- The event_id primary key prevents duplicate processing.
CREATE TABLE IF NOT EXISTS payment_events (
    event_id TEXT PRIMARY KEY,

    order_id UUID NOT NULL REFERENCES orders(id),
    amount NUMERIC(10,2) NOT NULL,

    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
