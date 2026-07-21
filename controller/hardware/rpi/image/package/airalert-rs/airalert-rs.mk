################################################################################
#
# airalert-rs
#
# The AirAlert Rust controller (rpi target), built from the in-tree Cargo
# workspace via Buildroot's cargo-package infrastructure (downloads crates,
# cross-compiles for the target). Produces one static binary — no runtime on the
# target. The site is the workspace root so the `core` path dependency resolves;
# `-p` selects the rpi member.
#
################################################################################

AIRALERT_RS_VERSION = 0.1.0
AIRALERT_RS_SITE = $(BR2_EXTERNAL_AIRALERTRS_PATH)/../../..
AIRALERT_RS_SITE_METHOD = local
AIRALERT_RS_LICENSE = MIT

# Build the rpi workspace member with the real hardware drivers (SDS011 + SCD41).
AIRALERT_RS_CARGO_BUILD_OPTS = --package airalert-controller-rpi --features rpi

define AIRALERT_RS_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/target/$(RUSTC_TARGET_NAME)/release/airalert-rpi \
		$(TARGET_DIR)/usr/bin/airalert-rpi
endef

$(eval $(cargo-package))
