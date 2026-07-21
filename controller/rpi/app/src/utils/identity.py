"""
Device identity for the self-registration model.

Every controller self-assigns a stable id on first boot and persists it. That
id is used as the MQTT client id, carried in the registration announce, and
used to build the per-device topics (``<id>/sensor``, ``<id>/task``,
``<id>/status``).

No id is ever handed down by the cloud: the shared ``config.toml`` only
bootstraps how to reach the broker (host/port + the shared registration
credential). The device connects, announces itself, and waits to be assigned
to a virtual slot in the cloud settings.
"""
import logging
import uuid
from pathlib import Path

#: Default location of the persisted device id (relative to the working dir).
DEFAULT_ID_FILE = "device_id"


def load_or_create_device_id(path: str = DEFAULT_ID_FILE) -> str:
    """
    Return this device's stable id, generating and persisting one on first use.

    :param path: file the id is stored in (created if absent)
    :return: the persisted device id (e.g. ``air-1a2b3c4d5e6f``)
    """
    file = Path(path)
    try:
        existing = file.read_text(encoding="utf-8").strip()
        if existing:
            return existing
    except FileNotFoundError:
        pass

    device_id = f"air-{uuid.uuid4().hex[:12]}"
    if file.parent != Path(""):
        file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(device_id + "\n", encoding="utf-8")
    logging.info(
        "HINT (identity): Assigned new device id %s (persisted at %s)", device_id, path
    )
    return device_id
