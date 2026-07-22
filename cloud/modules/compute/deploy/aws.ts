/**
 * compute · aws deploy — api + ingest as Lambda.
 *
 * The same @airalert/core handlers run as Node Lambda functions behind API
 * Gateway (Cognito authorizer) and IoT Core topic rules, over DynamoDB. The
 * Lambda code is the bundle produced by `deno task build:aws` (dist/aws/<name>);
 * run it before `pulumi up` on this platform.
 *
 * Cross-module wiring via `ctx.results`: the DynamoDB table ARNs (datastore) to
 * scope the Lambda IAM policy, and the Cognito user-pool ARN (auth) for the
 * gateway authorizer.
 */
import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import type { Deploy, DeployResult } from "../../contract.ts";

export const deploy: Deploy = (ctx): DeployResult => {
    const dsExports = ctx.results.datastore?.exports ?? {};
    const authExports = ctx.results.auth?.exports ?? {};
    const tableArns = [dsExports.devicesArn, dsExports.slotsArn, dsExports.measurementsArn]
        .filter((a): a is pulumi.Input<string> => a !== undefined);
    const userPoolArn = authExports.userPoolArn;
    if (userPoolArn === undefined) {
        throw new Error("compute/aws needs the auth module's userPoolArn export (auth must run on aws).");
    }

    const role = lambdaRole(tableArns);

    const api = new aws.lambda.Function("api", {
        runtime: "nodejs20.x",
        handler: "index.handler",
        code: new pulumi.asset.FileArchive("dist/aws/api"),
        role: role.arn,
        timeout: 30,
        environment: { variables: ctx.env },
    }, { dependsOn: ctx.dependsOn });

    const ingest = new aws.lambda.Function("ingest", {
        runtime: "nodejs20.x",
        handler: "index.handler",
        code: new pulumi.asset.FileArchive("dist/aws/ingest"),
        role: role.arn,
        // Must exceed a controller's interval (the handler sleeps before re-triggering).
        timeout: 300,
        environment: { variables: ctx.env },
    }, { dependsOn: ctx.dependsOn });

    const apiUrl = restApi(api, userPoolArn);
    iotRule(ingest);

    return {
        env: {},
        exports: { apiUrl },
        resources: [api, ingest],
    };
};

/** Lambda execution role with access to the DynamoDB tables and IoT. */
function lambdaRole(tableArns: pulumi.Input<string>[]): aws.iam.Role {
    const role = new aws.iam.Role("lambda-role", {
        assumeRolePolicy: JSON.stringify({
            Version: "2012-10-17",
            Statement: [{
                Effect: "Allow",
                Principal: { Service: "lambda.amazonaws.com" },
                Action: "sts:AssumeRole",
            }],
        }),
    });
    new aws.iam.RolePolicyAttachment("lambda-basic", {
        role: role.name,
        policyArn: "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole",
    });
    new aws.iam.RolePolicy("lambda-inline", {
        role: role.id,
        policy: pulumi.jsonStringify({
            Version: "2012-10-17",
            Statement: [
                {
                    Effect: "Allow",
                    Action: [
                        "dynamodb:GetItem",
                        "dynamodb:PutItem",
                        "dynamodb:UpdateItem",
                        "dynamodb:DeleteItem",
                        "dynamodb:Scan",
                        "dynamodb:Query",
                    ],
                    Resource: tableArns,
                },
                {
                    Effect: "Allow",
                    Action: [
                        "iot:CreateThing",
                        "iot:DeleteThing",
                        "iot:CreateKeysAndCertificate",
                        "iot:AttachThingPrincipal",
                        "iot:DetachThingPrincipal",
                        "iot:AttachPolicy",
                        "iot:ListThingPrincipals",
                        "iot:UpdateCertificate",
                        "iot:DeleteCertificate",
                        "iot:DescribeEndpoint",
                        "iot:Publish",
                    ],
                    Resource: "*",
                },
            ],
        }),
    });
    return role;
}

/** REST API with a {proxy+} catch-all behind a Cognito authorizer. */
function restApi(fn: aws.lambda.Function, userPoolArn: pulumi.Input<string>): pulumi.Output<string> {
    const api = new aws.apigateway.RestApi("api", { name: "AirAlertApi" });
    const authorizer = new aws.apigateway.Authorizer("cognito", {
        restApi: api.id,
        type: "COGNITO_USER_POOLS",
        providerArns: [userPoolArn],
        identitySource: "method.request.header.Authorization",
    });
    const proxy = new aws.apigateway.Resource("proxy", {
        restApi: api.id,
        parentId: api.rootResourceId,
        pathPart: "{proxy+}",
    });
    const method = new aws.apigateway.Method("proxy-any", {
        restApi: api.id,
        resourceId: proxy.id,
        httpMethod: "ANY",
        authorization: "COGNITO_USER_POOLS",
        authorizerId: authorizer.id,
    });
    const integration = new aws.apigateway.Integration("proxy-lambda", {
        restApi: api.id,
        resourceId: proxy.id,
        httpMethod: method.httpMethod,
        integrationHttpMethod: "POST",
        type: "AWS_PROXY",
        uri: fn.invokeArn,
    });
    new aws.lambda.Permission("api-invoke", {
        action: "lambda:InvokeFunction",
        "function": fn.name,
        principal: "apigateway.amazonaws.com",
        sourceArn: pulumi.interpolate`${api.executionArn}/*/*`,
    });
    const deployment = new aws.apigateway.Deployment("deploy", {
        restApi: api.id,
    }, { dependsOn: [integration] });
    const stage = new aws.apigateway.Stage("dev", {
        restApi: api.id,
        deployment: deployment.id,
        stageName: "dev",
    });
    return stage.invokeUrl;
}

/** IoT rules delivering `+/sensor` measurements and `registration` to the ingest Lambda. */
function iotRule(fn: aws.lambda.Function): void {
    new aws.lambda.Permission("iot-invoke", {
        action: "lambda:InvokeFunction",
        "function": fn.name,
        principal: "iot.amazonaws.com",
    });
    // Measurements from any device.
    new aws.iot.TopicRule("measurements", {
        name: "AirAlertMeasurementListener",
        enabled: true,
        sql: "SELECT topic() as topic, * as payload FROM '+/sensor'",
        sqlVersion: "2016-03-23",
        lambdas: [{ functionArn: fn.arn }],
    });
    // Device self-registration announcements.
    new aws.iot.TopicRule("registration", {
        name: "AirAlertRegistrationListener",
        enabled: true,
        sql: "SELECT topic() as topic, * as payload FROM 'registration'",
        sqlVersion: "2016-03-23",
        lambdas: [{ functionArn: fn.arn }],
    });
}
