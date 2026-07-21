-- AirAlert PostgreSQL schema (docker platform datastore).
-- Applied idempotently by PostgresDatastore.init() on service boot.

CREATE TABLE IF NOT EXISTS controllers (
    id              TEXT PRIMARY KEY,
    name            TEXT        NOT NULL,
    interval        INTEGER     NOT NULL CHECK (interval >= 10),
    config_url      TEXT        NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Broker credentials (device: kind='controller', internal service: kind='service').
-- Password stored as sha256(salt || password) so EMQX uses salt_position = prefix.
CREATE TABLE IF NOT EXISTS mqtt_credentials (
    username        TEXT PRIMARY KEY,
    salt            TEXT        NOT NULL,
    password_hash   TEXT        NOT NULL,
    kind            TEXT        NOT NULL DEFAULT 'controller',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS measurements (
    id              BIGSERIAL PRIMARY KEY,
    controller_id   TEXT        NOT NULL REFERENCES controllers(id) ON DELETE CASCADE,
    ts              TIMESTAMPTZ NOT NULL DEFAULT now(),
    pm2_5           DOUBLE PRECISION,
    pm10            DOUBLE PRECISION,
    co2             DOUBLE PRECISION,
    temperature     DOUBLE PRECISION,
    humidity        DOUBLE PRECISION
);

CREATE INDEX IF NOT EXISTS measurements_controller_ts_idx ON measurements (controller_id, ts);
CREATE INDEX IF NOT EXISTS measurements_ts_idx ON measurements (ts);
