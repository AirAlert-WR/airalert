#!/bin/sh
# Buildroot post-build hook: ensure the AirAlert scripts are executable in the
# target rootfs (git may not preserve the bit through every overlay path).
set -e

TARGET_DIR="$1"

chmod 0755 \
    "$TARGET_DIR/usr/local/bin/airalert-provision.sh" \
    "$TARGET_DIR/usr/local/bin/airalert-fetch-config.py" \
    "$TARGET_DIR/etc/init.d/S97airalert-provision" \
    "$TARGET_DIR/etc/init.d/S98airalert"
