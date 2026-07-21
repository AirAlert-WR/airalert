#!/usr/bin/env python3
"""
First-boot config fetcher (registration model, option 1a).

Downloads the shared **broker-bootstrap** config.toml from the cloud and writes
it to the destination path. The image is generic: this bootstrap carries only
how to reach the broker plus the shared registration credential — no device id
(the controller self-assigns one and registers over MQTT).

Reads from the environment:
  AIRALERT_CONFIG_URL       cloud base URL (…/config/bootstrap is appended)
  AIRALERT_BOOTSTRAP_TOKEN  optional bearer token for the device-facing endpoint

Usage: airalert-fetch-config.py <dest-config.toml>
"""
import os
import ssl
import sys
import urllib.request

FETCH_PATH = "/config/bootstrap"


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: airalert-fetch-config.py <dest>", file=sys.stderr)
        return 2

    base = os.environ.get("AIRALERT_CONFIG_URL", "").rstrip("/")
    if not base:
        print("airalert: AIRALERT_CONFIG_URL is unset", file=sys.stderr)
        return 1

    url = base + FETCH_PATH
    req = urllib.request.Request(url)
    token = os.environ.get("AIRALERT_BOOTSTRAP_TOKEN")
    if token:
        req.add_header("Authorization", "Bearer " + token)

    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=15, context=ctx) as resp:
        data = resp.read()

    dest = sys.argv[1]
    with open(dest, "wb") as f:
        f.write(data)
    print(f"airalert: fetched {url} -> {dest} ({len(data)} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
