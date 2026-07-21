# Local stack (docker-compose)

Quickest way to bring up the whole AirAlert cloud and verify the end-to-end
pipeline. The Pulumi program at the repo root (`infra/`, docker platform)
mirrors this exact topology.

```bash
cd cloud/deploy
docker compose up --build
```

Services:

| Service | URL / port | Notes |
|---------|-----------|-------|
| api | http://localhost:8000 | REST API (`/health`, `/controllers`, `/data/*`) |
| ingest | — | MQTT worker (`+/sensor` → Postgres → `<id>/task`) |
| EMQX | mqtt://localhost:1883, dashboard http://localhost:18083 | broker (dashboard: admin/public) |
| MinIO | http://localhost:9000, console http://localhost:9001 | S3 storage (airalert/airalert123) |
| FusionAuth | http://localhost:9011 | OIDC (admin@airalert.local / admin; app "AirAlert Web Panel") |
| PostgreSQL | localhost:5432 | airalert/airalert |

Auth is **disabled by default** (`AUTH_ENABLED=false` on the api service) so you
can exercise the pipeline immediately. Flip it to `true` once you want the API to
require FusionAuth tokens (set the tenant issuer — see `fusionauth/kickstart.json`).

## End-to-end smoke test

```bash
# 1. Register a controller
curl -s -X POST http://localhost:8000/controllers \
  -H 'content-type: application/json' \
  -d '{"name":"Living room","interval":10}'
# -> { "message": "...", "id": "controller-<ts>" }

# 2. Download its config archive (URL is the row's config_url / MinIO link);
#    it contains config.toml. Run the Python controller with it (dummy mode
#    works off-Pi):
#      cd controller && uv sync && uv run python main.py
#    The controller publishes on <id>/sensor; ingest stores it and re-triggers.

# 3. Read measurements back
curl -s "http://localhost:8000/data/forTime?untilTimeStamp=$(date -u -d '-1 hour' +%FT%TZ)&segments=6"
```

## Enabling MQTT auth

The broker authenticates every client against the `mqtt_credentials` table
(`sha256`, `salt_position = prefix`). Device rows are written by the API on
registration; the ingest service account is seeded on its boot. No extra steps
needed — it works out of the box.
