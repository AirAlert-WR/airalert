#!/bin/sh
# First-boot provisioning (Rust image): obtain the shared broker-bootstrap
# config.toml once, using wget (no Python on this image).
#
#   1. A config.toml already present (pre-flashed) -> keep it, mark done.
#   2. Otherwise fetch it from AIRALERT_CONFIG_URL/config/bootstrap.
set -eu

APP_DIR=/opt/airalert
CONFIG="$APP_DIR/config.toml"
ENV_FILE=/boot/airalert-provision.env
STAMP="$APP_DIR/.provisioned"

mkdir -p "$APP_DIR"
[ -f "$STAMP" ] && exit 0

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
if [ -z "${AIRALERT_CONFIG_URL:-}" ]; then
    echo "airalert: AIRALERT_CONFIG_URL unset in $ENV_FILE" >&2
    exit 0
fi

URL="${AIRALERT_CONFIG_URL%/}/config/bootstrap"
AUTH=""
[ -n "${AIRALERT_BOOTSTRAP_TOKEN:-}" ] && AUTH="--header=Authorization: Bearer ${AIRALERT_BOOTSTRAP_TOKEN}"

i=1
while [ "$i" -le 5 ]; do
    # shellcheck disable=SC2086
    if wget -q $AUTH -O "$CONFIG" "$URL"; then
        touch "$STAMP"
        echo "airalert: fetched $URL -> $CONFIG"
        exit 0
    fi
    echo "airalert: fetch attempt $i failed; retrying" >&2
    i=$((i + 1))
    sleep 5
done

echo "airalert: provisioning failed; will retry next boot" >&2
exit 0
