/**
 * auth · aws deploy — Amazon Cognito user pool (ComponentResource).
 *
 * Email-login user pool + a public web-panel client. The issuer URL feeds the
 * same OIDC-discovery middleware the docker platform uses; the pool **ARN** is a
 * typed output the compute module's API Gateway authorizer consumes.
 */
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import type { EnvMap } from "@airalert/modules/config.ts";
import { ENV } from "../module.ts";

export interface AwsAuthArgs {
    /** Auth config the instance owns (bootstrapToken is a secret). */
    authEnabled: boolean;
    awsRegion: string;
    bootstrapToken: pulumi.Input<string>;
}

export class AwsAuth extends pulumi.ComponentResource {
    readonly env: EnvMap;
    /** Cognito user-pool ARN for the compute API Gateway authorizer. */
    readonly userPoolArn: pulumi.Output<string>;

    constructor(name: string, args: AwsAuthArgs, opts?: pulumi.ComponentResourceOptions) {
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

        const issuer = pulumi.interpolate`https://cognito-idp.${args.awsRegion}.amazonaws.com/${userPool.id}`;
        this.env = {
            [ENV.OIDC_ISSUER]: issuer,
            [ENV.AUTH_ENABLED]: String(args.authEnabled),
            [ENV.BOOTSTRAP_TOKEN]: args.bootstrapToken,
        };
        this.userPoolArn = userPool.arn;
        this.registerOutputs({ env: this.env, userPoolArn: this.userPoolArn });
    }
}
