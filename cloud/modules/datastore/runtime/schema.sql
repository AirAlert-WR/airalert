-- AirAlert PostgreSQL schema (docker platform datastore) — registration model.
-- Applied idempotently by PostgresDatastore.init() on service boot.

-- Physical, self-registered devices.
CREATE TABLE IF NOT EXISTS devices (
    id          TEXT PRIMARY KEY,
    target      TEXT,
    last_seen   TIMESTAMPTZ NOT NULL DEFAULT now(),
    online      BOOLEAN     NOT NULL DEFAULT true
);

-- Virtual slots (logical settings) + the assigned device (at most one per device).
CREATE TABLE IF NOT EXISTS slots (
    id           TEXT PRIMARY KEY,
    name         TEXT        NOT NULL,
    interval_sec INTEGER     NOT NULL CHECK (interval_sec >= 10),
    device_id    TEXT UNIQUE REFERENCES devices(id) ON DELETE SET NULL
);

-- Measurements, keyed by device.
CREATE TABLE IF NOT EXISTS measurements (
    id            BIGSERIAL PRIMARY KEY,
    device_id     TEXT        NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    ts            TIMESTAMPTZ NOT NULL DEFAULT now(),
    pm2_5         DOUBLE PRECISION,
    pm10          DOUBLE PRECISION,
    co2           DOUBLE PRECISION,
    temperature   DOUBLE PRECISION,
    humidity      DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS measurements_device_ts_idx ON measurements (device_id, ts);
CREATE INDEX IF NOT EXISTS measurements_ts_idx ON measurements (ts);

-- Broker credentials the broker (EMQX) authenticates against — the shared
-- service + registration accounts (sha256(salt || password), salt_position = prefix).
CREATE TABLE IF NOT EXISTS mqtt_credentials (
    username        TEXT PRIMARY KEY,
    salt            TEXT        NOT NULL,
    password_hash   TEXT        NOT NULL,
    kind            TEXT        NOT NULL DEFAULT 'service',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
