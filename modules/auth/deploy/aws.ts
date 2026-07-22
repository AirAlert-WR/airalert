/**
 * auth · aws deploy — Amazon Cognito user pool.
 *
 * Email-login user pool + a public web-panel client. The issuer URL feeds the
 * same OIDC-discovery middleware the docker platform uses; on AWS the API
 * Gateway authorizer also validates against this pool (see the compute module).
 */
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import { cfg } from "../../config.ts";
import type { Deploy, DeployResult } from "../../contract.ts";
import { ENV } from "../module.ts";

export const deploy: Deploy = (): DeployResult => {
    const userPool = new aws.cognito.UserPool("users", {
        usernameAttributes: ["email"],
        autoVerifiedAttributes: ["email"],
    });
    new aws.cognito.UserPoolClient("webpanel", {
        userPoolId: userPool.id,
        generateSecret: false,
        explicitAuthFlows: ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
    });

    const issuer = pulumi.interpolate`https://cognito-idp.${cfg.awsRegion}.amazonaws.com/${userPool.id}`;
    return {
        env: {
            [ENV.OIDC_ISSUER]: issuer,
            [ENV.AUTH_ENABLED]: String(cfg.authEnabled),
            [ENV.BOOTSTRAP_TOKEN]: cfg.bootstrapToken,
        },
        // The compute module's API Gateway authorizer needs the pool ARN.
        exports: { userPoolArn: userPool.arn },
        resources: [userPool],
    };
};
