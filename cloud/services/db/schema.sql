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
    -- Per-device MQTT credentials (broker authenticates against these).
    mqtt_username   TEXT        NOT NULL,
    mqtt_password_salt TEXT     NOT NULL,
    mqtt_password_hash TEXT     NOT NULL, -- sha256(salt || password), hex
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
