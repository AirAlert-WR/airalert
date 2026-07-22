/**
 * auth · aws deploy — Amazon Cognito user pool (ComponentResource).
 *
 * Email-login user pool + a public web-panel client. The issuer URL feeds the
 * same OIDC-discovery middleware the docker platform uses; the pool **ARN** is a
 * typed output the compute module's API Gateway authorizer consumes.
 */
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import { cfg, type EnvMap } from "../../config.ts";
import { ENV } from "../module.ts";

export class AwsAuth extends pulumi.ComponentResource {
    readonly env: EnvMap;
    /** Cognito user-pool ARN for the compute API Gateway authorizer. */
    readonly userPoolArn: pulumi.Output<string>;

    constructor(name: string, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:auth:Cognito", name, {}, opts);

        const userPool = new aws.cognito.UserPool("users", {
            usernameAttributes: ["email"],
            autoVerifiedAttributes: ["email"],
        }, { parent: this });
        new aws.cognito.UserPoolClient("webpanel", {
            userPoolId: userPool.id,
            generateSecret: false,
            explicitAuthFlows: ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
        }, { parent: this });

        const issuer = pulumi.interpolate`https://cognito-idp.${cfg.awsRegion}.amazonaws.com/${userPool.id}`;
        this.env = {
            [ENV.OIDC_ISSUER]: issuer,
            [ENV.AUTH_ENABLED]: String(cfg.authEnabled),
            [ENV.BOOTSTRAP_TOKEN]: cfg.bootstrapToken,
        };
        this.userPoolArn = userPool.arn;
        this.registerOutputs({ env: this.env, userPoolArn: this.userPoolArn });
    }
}
