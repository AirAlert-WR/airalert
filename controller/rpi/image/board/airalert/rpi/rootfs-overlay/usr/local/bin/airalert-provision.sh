#!/bin/sh
# First-boot provisioning: obtain the shared broker-bootstrap config.toml once.
#
# Order of precedence:
#   1. A config.toml already present (pre-flashed) -> keep it, mark done.
#   2. Otherwise fetch it from AIRALERT_CONFIG_URL (from the boot-partition env).
# Once a config exists the stamp file prevents any refetch on later boots.
set -eu

APP_DIR=/opt/airalert
CONFIG="$APP_DIR/config.toml"
ENV_FILE=/boot/airalert-provision.env
STAMP="$APP_DIR/.provisioned"

[ -f "$STAMP" ] && exit 0

# Pre-flashed config (flash-the-config path) — accept and finish.
if [ -f "$CONFIG" ]; then
    touch "$STAMP"
    exit 0
fi

if [ ! -f "$ENV_FILE" ]; then
    echo "airalert: no $ENV_FILE yet; will retry next boot" >&2
    exit 0
fi

# shellcheck disable=SC1090
. "$ENV_FILE"
export AIRALERT_CONFIG_URL AIRALERT_BOOTSTRAP_TOKEN 2>/dev/null || true

if [ -z "${AIRALERT_CONFIG_URL:-}" ]; then
    echo "airalert: AIRALERT_CONFIG_URL unset in $ENV_FILE" >&2
    exit 0
fi

# Retry a few times — networking may still be coming up on first boot.
i=1
while [ "$i" -le 5 ]; do
    if python3 /usr/local/bin/airalert-fetch-config.py "$CONFIG"; then
        touch "$STAMP"
        exit 0
    fi
    echo "airalert: fetch attempt $i failed; retrying" >&2
    i=$((i + 1))
    sleep 5
done

echo "airalert: provisioning failed; will retry next boot" >&2
exit 0
