import * as docker from "@pulumi/docker";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cfg, deployDir } from "../config.ts";

/** Keycloak container (OIDC) with the AirAlert realm imported on start. */
export function createKeycloak(network: docker.Network) {
    const image = new docker.RemoteImage("keycloak-image", {
        name: "quay.io/keycloak/keycloak:26.0",
        keepLocally: true,
    });

    const realm = readFileSync(resolve(deployDir, "keycloak/airalert-realm.json"), "utf-8");

    const container = new docker.Container("keycloak", {
        name: "airalert-keycloak",
        image: image.imageId,
        restart: "unless-stopped",
        command: ["start-dev", "--import-realm"],
        envs: [
            "KC_BOOTSTRAP_ADMIN_USERNAME=admin",
            "KC_BOOTSTRAP_ADMIN_PASSWORD=admin",
            "KC_HTTP_ENABLED=true",
            "KC_HOSTNAME_STRICT=false",
        ],
        networksAdvanced: [{ name: network.name, aliases: ["keycloak"] }],
        uploads: [{
            file: "/opt/keycloak/data/import/airalert-realm.json",
            content: realm,
        }],
        ports: [{ internal: 8080, external: cfg.keycloakPort }],
    });

    return { container, image };
}
