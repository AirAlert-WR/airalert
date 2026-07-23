/**
 * @airalert/cloud — the collection's **public API** towards an instance.
 *
 * An instance (the in-repo `stack.ts`, `instances/dev`, or an external Pulumi
 * project) imports exactly this: `composeStack` plus the config types it needs
 * to describe its topology, params and secret references. Nothing reaches past
 * this barrel into a module's internals — that is the package boundary (G1).
 */
export { composeStack } from "./composeStack.ts";
export type {
    InstanceConfig,
    InstanceParams,
    ModuleName,
    SecretRefs,
    StackOutputs,
} from "./composeStack.ts";
