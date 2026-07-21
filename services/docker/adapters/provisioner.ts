import { buildConfigArchive, type DeviceProvisioner, type ProvisionResult } from "@airalert/core";
import { newDeviceCredentials } from "../credentials.ts";
import { deviceMqtt } from "../config.ts";

/** Broker credential stored for EMQX's Postgres authentication. */
export interface MqttCredential {
    username: string;
    salt: string;
    passwordHash: string;
    kind: "controller" | "service";
}

/** Docker-local store for broker credentials (not part of the universal port). */
export interface CredentialStore {
    upsertCredential(cred: MqttCredential): Promise<void>;
    deleteCredential(username: string): Promise<void>;
}

/**
 * Docker device provisioner: issues a username/password credential (EMQX
 * authenticates it against Postgres) and builds a `config.toml` archive with
 * those credentials.
 */
export class DockerDeviceProvisioner implements DeviceProvisioner {
    constructor(private readonly creds: CredentialStore) {}

    async provision(controllerId: string): Promise<ProvisionResult> {
        const { password, salt, hash } = await newDeviceCredentials();
        await this.creds.upsertCredential({
            username: controllerId,
            salt,
            passwordHash: hash,
            kind: "controller",
        });
        const configArchive = await buildConfigArchive({
            username: controllerId,
            password,
            path_RootCA: "certs/rootCA.pem",
            path_Certificate: "certs/certificate.pem.crt",
            path_PrivateKey: "certs/private.pem.key",
            use_tls: deviceMqtt.useTls,
            host: deviceMqtt.host,
            port: deviceMqtt.port,
            id: controllerId,
        });
        return { configArchive };
    }

    async deprovision(controllerId: string): Promise<void> {
        await this.creds.deleteCredential(controllerId);
    }
}
