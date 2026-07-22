/**
 * Platform-neutral ports for the registration model.
 *
 * The datastore module now **owns** these contracts (`modules/datastore/module.ts`),
 * so they live with the adapters that implement them. This file re-exports them
 * (type-only, erased at runtime) so the `@airalert/core` handlers keep importing
 * their ports from one place — `core` gains no dependency on the module at
 * runtime, only a shared type.
 *
 * Physical **devices** self-register over MQTT; logical **slots** hold the
 * cloud-side settings and reference the assigned device. The handlers in
 * `core/handlers` depend only on {@link Datastore}; each platform provides the
 * concrete adapter (Postgres for docker, DynamoDB for AWS). {@link BackupStore}
 * adds the Admin CLI's backup/restore capability.
 */
export type { BackupStore, Datastore } from "@airalert/modules/datastore/module.ts";
