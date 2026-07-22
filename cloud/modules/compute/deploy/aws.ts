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

    /** REST API with a {proxy+} catch-all behind a Cognito authorizer. */
    private restApi(fn: aws.lambda.Function, userPoolArn: pulumi.Input<string>): pulumi.Output<string> {
        const api = new aws.apigateway.RestApi("api", { name: "AirAlertApi" }, { parent: this });
        const authorizer = new aws.apigateway.Authorizer("cognito", {
            restApi: api.id,
            type: "COGNITO_USER_POOLS",
            providerArns: [userPoolArn],
            identitySource: "method.request.header.Authorization",
        }, { parent: this });
        const proxy = new aws.apigateway.Resource("proxy", {
            restApi: api.id,
            parentId: api.rootResourceId,
            pathPart: "{proxy+}",
        }, { parent: this });
        const method = new aws.apigateway.Method("proxy-any", {
            restApi: api.id,
            resourceId: proxy.id,
            httpMethod: "ANY",
            authorization: "COGNITO_USER_POOLS",
            authorizerId: authorizer.id,
        }, { parent: this });
        const integration = new aws.apigateway.Integration("proxy-lambda", {
            restApi: api.id,
            resourceId: proxy.id,
            httpMethod: method.httpMethod,
            integrationHttpMethod: "POST",
            type: "AWS_PROXY",
            uri: fn.invokeArn,
        }, { parent: this });
        new aws.lambda.Permission("api-invoke", {
            action: "lambda:InvokeFunction",
            "function": fn.name,
            principal: "apigateway.amazonaws.com",
            sourceArn: pulumi.interpolate`${api.executionArn}/*/*`,
        }, { parent: this });
        const deployment = new aws.apigateway.Deployment("deploy", {
            restApi: api.id,
        }, { parent: this, dependsOn: [integration] });
        const stage = new aws.apigateway.Stage("dev", {
            restApi: api.id,
            deployment: deployment.id,
            stageName: "dev",
        }, { parent: this });
        return stage.invokeUrl;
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
