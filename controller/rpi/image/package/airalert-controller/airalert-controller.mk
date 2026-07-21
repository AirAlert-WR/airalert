################################################################################
#
# airalert-controller
#
# The AirAlert Python controller, installed from the in-tree app/ directory
# (local site method — no download). Runtime Python dependencies come from the
# selected Buildroot python-* packages; any pure-Python dep not packaged by
# Buildroot (e.g. tomli-w) is vendored into app/src/vendor and picked up here.
#
################################################################################

AIRALERT_CONTROLLER_VERSION = 1.0
AIRALERT_CONTROLLER_SITE = $(BR2_EXTERNAL_AIRALERT_PATH)/../app
AIRALERT_CONTROLLER_SITE_METHOD = local
AIRALERT_CONTROLLER_LICENSE = MIT

define AIRALERT_CONTROLLER_INSTALL_TARGET_CMDS
	$(INSTALL) -d -m 0755 $(TARGET_DIR)/opt/airalert
	cp -a $(@D)/main.py $(TARGET_DIR)/opt/airalert/
	cp -a $(@D)/src $(TARGET_DIR)/opt/airalert/
endef

$(eval $(generic-package))
