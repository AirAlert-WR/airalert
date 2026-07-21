#!/usr/bin/env bash
# Buildroot image build orchestration for the AirAlert rpi target.
#
# Clones a pinned Buildroot (unless $BR2_DIR points at an existing checkout),
# applies our external defconfig and builds a flashable sdcard image. This is
# the thin wrapper the Nix `rpi-image` app invokes; Nix only orchestrates — the
# image itself is pure Buildroot.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
BR_VERSION="${BR_VERSION:-2024.11.x}"
BR_DIR="${BR2_DIR:-$HERE/.buildroot}"
DEFCONFIG="airalert_rpi_defconfig"

if [ ! -d "$BR_DIR" ]; then
    echo ">> Cloning Buildroot $BR_VERSION into $BR_DIR"
    git clone --depth 1 --branch "$BR_VERSION" https://github.com/buildroot/buildroot "$BR_DIR"
fi

echo ">> Configuring ($DEFCONFIG, external=$HERE)"
make -C "$BR_DIR" BR2_EXTERNAL="$HERE" "$DEFCONFIG"

echo ">> Building (this takes a while on a first run)"
make -C "$BR_DIR" BR2_EXTERNAL="$HERE"

IMG="$BR_DIR/output/images/sdcard.img"
echo ">> Done. Flashable image: $IMG"
