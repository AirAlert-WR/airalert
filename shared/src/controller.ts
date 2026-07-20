import { z } from "zod";

/**
 * Logical controller type identifier.
 *
 * Historically this was the AWS IoT "thing type". In the provider-neutral
 * setup it is just a constant tag used to classify registered controllers.
 */
export const TYPE_CONTROLLER = "AirAlertController";

/* -------------------------------------------------------------------------- */
/*  Cloud-side controller settings                                            */
/* -------------------------------------------------------------------------- */

/**
 * Schema for the cloud-based WRITABLE controller config.
 *
 * @author Danilo Bleul
 * @since 1.0
 *
 * @member name the controller's custom name for additional identification
 * @member interval the time interval (in s) between two measurement triggers
 */
export const MutableControllerCloudSettingsSchema = z.object({
    name: z.string().min(1),
    interval: z.number().int().positive().min(10),
});
/**
 * Type for the cloud-based writable controller config.
 *
 * @see MutableControllerCloudSettingsSchema
 */
export type MutableControllerCloudSettings = z.infer<typeof MutableControllerCloudSettingsSchema>;
/**
 * Default values for the cloud-based writable controller config.
 *
 * @see MutableControllerCloudSettings
 */
export const DEFAULT_MUTABLE_CONTROLLER_CLOUD_SETTINGS: MutableControllerCloudSettings = {
    name: "AControllerName",
    interval: 15,
};

/**
 * Schema for the cloud-based FULL controller config.
 *
 * @author Danilo Bleul
 * @since 1.0
 *
 * @member id the controller's initial NON-CHANGEABLE identification
 * @member configURL the link to the ZIP archive containing the local configuration files
 * @member settings the embedded writable settings
 * @see MutableControllerCloudSettingsSchema
 */
export const ControllerCloudSettingsSchema = z.object({
    id: z.string().min(1),
    configURL: z.string().min(1),
    settings: MutableControllerCloudSettingsSchema,
});
/**
 * Type for the cloud-based full controller config.
 *
 * @see ControllerCloudSettingsSchema
 */
export type ControllerCloudSettings = z.infer<typeof ControllerCloudSettingsSchema>;

/* -------------------------------------------------------------------------- */
/*  Controller-local config (INI file on the device)                          */
/* -------------------------------------------------------------------------- */

/**
 * Schema for the local controller config (ATTENTION: INI file format).
 *
 * This mirrors the `[mqtt]` section the Python controller reads from its
 * `config.ini`, so it stays in sync across cloud and controller.
 *
 * @author Danilo Bleul
 * @since 1.0
 *
 * @member username the login username
 * @member password the login password
 * @member path_RootCA the local file path to the root CA
 * @member path_Certificate the local file path to the certificate
 * @member path_PrivateKey the local file path to the private key
 * @member use_tls state for using tls as connection base
 * @member host link/ip to the MQTT broker
 * @member port public broker port
 * @member id the id of the controller (CRITICAL)
 */
export const ControllerConfigSchema = z.object({
    mqtt: z.object({
        username: z.string(),
        password: z.string(),
        path_RootCA: z.string(),
        path_Certificate: z.string(),
        path_PrivateKey: z.string(),
        use_tls: z.boolean(),
        host: z.string().min(1),
        port: z.number().int().min(0).max(65535),
        id: z.string().min(1),
    }),
});
/**
 * Type for the controller configuration.
 *
 * @see ControllerConfigSchema
 */
export type ControllerConfig = z.infer<typeof ControllerConfigSchema>;
