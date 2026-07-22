/**
 * Broker credentials the docker platform's EMQX authenticates against.
 *
 * In the registration model there is no per-device provisioning: devices
 * connect with a shared **registration** credential and self-announce; the
 * **service** credential is used by the ingest worker. Both are seeded on boot.
 */
export interface MqttCredential {
    username: string;
    salt: string;
    passwordHash: string;
    kind: "service" | "registration";
}

/** Docker-local store for broker credentials (not part of the universal port). */
export interface CredentialStore {
    upsertCredential(cred: MqttCredential): Promise<void>;
    deleteCredential(username: string): Promise<void>;
}
