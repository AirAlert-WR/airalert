/**
 * compute · aws deploy — api + ingest as Lambda (ComponentResource).
 *
 * The same @airalert/core handlers run as Node Lambda functions behind API
 * Gateway (Cognito authorizer) and IoT Core topic rules, over DynamoDB. The
 * Lambda code is the bundle produced by `deno task build:aws` (dist/aws/<name>);
 * run it before `pulumi up` on this platform.
 *
 * Cross-module wiring is now typed constructor args: the DynamoDB table ARNs
 * (from the datastore component) scope the Lambda IAM policy, and the Cognito
 * user-pool ARN (from the auth component) drives the gateway authorizer. Passing
 * those outputs both provides the value and records the dependency.
 */
import * as aws from "@pulumi/aws";
import * as apigateway from "@pulumi/aws-apigateway";
import * as pulumi from "@pulumi/pulumi";
import { type EnvMap } from "../../config.ts";

export interface AwsComputeArgs {
    /** The fully-composed service env (datastore + broker + auth bind points). */
    env: EnvMap;
    /** DynamoDB table ARNs (from the datastore component) for the Lambda IAM policy. */
    tableArns: pulumi.Input<string>[];
    /** Cognito user-pool ARN (from the auth component) for the gateway authorizer. */
    userPoolArn: pulumi.Input<string>;
}

export class AwsCompute extends pulumi.ComponentResource {
    /** Invoke URL of the deployed API Gateway stage. */
    readonly apiUrl: pulumi.Output<string>;

    constructor(name: string, args: AwsComputeArgs, opts?: pulumi.ComponentResourceOptions) {
        super("airalert:compute:Lambda", name, {}, opts);

        const role = this.lambdaRole(args.tableArns);

        const api = new aws.lambda.Function("api", {
            runtime: "nodejs20.x",
            handler: "index.handler",
            code: new pulumi.asset.FileArchive("dist/aws/api"),
            role: role.arn,
            timeout: 30,
            environment: { variables: args.env },
        }, { parent: this });

        const ingest = new aws.lambda.Function("ingest", {
            runtime: "nodejs20.x",
            handler: "index.handler",
            code: new pulumi.asset.FileArchive("dist/aws/ingest"),
            role: role.arn,
            // Must exceed a controller's interval (the handler sleeps before re-triggering).
            timeout: 300,
            environment: { variables: args.env },
        }, { parent: this });

        this.apiUrl = this.restApi(api, args.userPoolArn);
        this.iotRule(ingest);
        this.registerOutputs({ apiUrl: this.apiUrl });
    }

    /** Lambda execution role with access to the DynamoDB tables and IoT. */
    private lambdaRole(tableArns: pulumi.Input<string>[]): aws.iam.Role {
        const role = new aws.iam.Role("lambda-role", {
            assumeRolePolicy: JSON.stringify({
                Version: "2012-10-17",
                Statement: [{
                    Effect: "Allow",
                    Principal: { Service: "lambda.amazonaws.com" },
                    Action: "sts:AssumeRole",
                }],
            }),
        }, { parent: this });
        new aws.iam.RolePolicyAttachment("lambda-basic", {
            role: role.name,
            policyArn: "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole",
        }, { parent: this });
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
        }, { parent: this });
        return role;
    }

    /**
     * REST API with a `{proxy+}` catch-all forwarding every method to the api
     * Lambda, behind a Cognito authorizer. `@pulumi/aws-apigateway`'s RestAPI
     * component handles the stage/deployment/integration/permission plumbing; a
     * Cognito authorizer is simply a route authorizer carrying the pool ARNs.
     */
    private restApi(fn: aws.lambda.Function, userPoolArn: pulumi.Input<string>): pulumi.Output<string> {
        const api = new apigateway.RestAPI("api", {
            stageName: "dev",
            routes: [{
                path: "/{proxy+}",
                method: "ANY",
                eventHandler: fn,
                authorizers: [{
                    parameterName: "Authorization",
                    identitySource: ["method.request.header.Authorization"],
                    providerARNs: [userPoolArn],
                }],
            }],
        }, { parent: this });
        return api.url;
    }

    /** IoT rules delivering `+/sensor` measurements and `registration` to the ingest Lambda. */
    private iotRule(fn: aws.lambda.Function): void {
        new aws.lambda.Permission("iot-invoke", {
            action: "lambda:InvokeFunction",
            "function": fn.name,
            principal: "iot.amazonaws.com",
        }, { parent: this });
        // Measurements from any device.
        new aws.iot.TopicRule("measurements", {
            name: "AirAlertMeasurementListener",
            enabled: true,
            sql: "SELECT topic() as topic, * as payload FROM '+/sensor'",
            sqlVersion: "2016-03-23",
            lambdas: [{ functionArn: fn.arn }],
        }, { parent: this });
        // Device self-registration announcements.
        new aws.iot.TopicRule("registration", {
            name: "AirAlertRegistrationListener",
            enabled: true,
            sql: "SELECT topic() as topic, * as payload FROM 'registration'",
            sqlVersion: "2016-03-23",
            lambdas: [{ functionArn: fn.arn }],
        }, { parent: this });
    }
}
