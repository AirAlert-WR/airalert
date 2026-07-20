-- AirAlert database schema (provider-neutral, PostgreSQL).
--
-- Replaces the former AWS DynamoDB table `AirAlertData` and the IoT "thing"
-- registry. Applied automatically on first boot of the api/ingest services
-- (see cloud/services/common/db.ts::ensureSchema).

-- Registered controllers (formerly AWS IoT "things" + device shadow desired state).
CREATE TABLE IF NOT EXISTS controllers (
    id              TEXT PRIMARY KEY,
    name            TEXT        NOT NULL,
    interval        INTEGER     NOT NULL CHECK (interval >= 10),
    config_url      TEXT        NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- MQTT credentials the broker (EMQX) authenticates against. Holds both device
-- credentials (kind='controller', username = controller id) and the internal
-- service account (kind='service'). Password stored as sha256(salt || password)
-- so EMQX can be configured with `salt_position = prefix`.
CREATE TABLE IF NOT EXISTS mqtt_credentials (
    username        TEXT PRIMARY KEY,
    salt            TEXT        NOT NULL,
    password_hash   TEXT        NOT NULL,
    kind            TEXT        NOT NULL DEFAULT 'controller',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Measurement entries (formerly DynamoDB `AirAlertData`).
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

CREATE INDEX IF NOT EXISTS measurements_controller_ts_idx
    ON measurements (controller_id, ts);
CREATE INDEX IF NOT EXISTS measurements_ts_idx
    ON measurements (ts);
