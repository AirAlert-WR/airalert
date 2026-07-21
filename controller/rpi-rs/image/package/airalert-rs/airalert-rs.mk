################################################################################
#
# airalert-rs
#
# The AirAlert Rust controller, built from the in-tree app/ crate via Buildroot's
# cargo-package infrastructure (downloads crates, cross-compiles for the target).
# Produces one static binary — no runtime needed on the target.
#
################################################################################

AIRALERT_RS_VERSION = 0.1.0
AIRALERT_RS_SITE = $(BR2_EXTERNAL_AIRALERTRS_PATH)/../app
AIRALERT_RS_SITE_METHOD = local
AIRALERT_RS_LICENSE = MIT

# Build with the real hardware drivers (SDS011 serial + SCD41 I2C).
AIRALERT_RS_CARGO_BUILD_OPTS = --features rpi

define AIRALERT_RS_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/target/$(RUSTC_TARGET_NAME)/release/airalert-rpi-rs \
		$(TARGET_DIR)/usr/bin/airalert-rpi-rs
endef

$(eval $(cargo-package))
