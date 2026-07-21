import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import { cfg } from "../../config.ts";
import type {
    AuthResult,
    BrokerResult,
    ComponentResult,
    ComputeResult,
    Platform,
    ServiceWiring,
} from "../../interfaces.ts";

/**
 * AWS-native target. The same @airalert/core handlers run as Lambda functions
 * behind API Gateway (Cognito authorizer) and an IoT Core topic rule, over
 * DynamoDB + S3, with device provisioning through IoT Core certificates.
 *
 * The Lambda code is the bundle produced by `deno task build:aws`
 * (dist/aws/<name>); run it before `pulumi up` on this platform.
 */
export class AwsPlatform implements Platform {
    private devicesTable!: aws.dynamodb.Table;
    private slotsTable!: aws.dynamodb.Table;
    private measurementsTable!: aws.dynamodb.Table;
    private bucket!: aws.s3.BucketV2;
    private thingType!: aws.iot.ThingType;
    private iotPolicy!: aws.iot.Policy;
    private userPool!: aws.cognito.UserPool;

    datastore(): ComponentResult {
        this.devicesTable = new aws.dynamodb.Table("devices", {
            billingMode: "PAY_PER_REQUEST",
            hashKey: "id",
            attributes: [{ name: "id", type: "S" }],
        });
        this.slotsTable = new aws.dynamodb.Table("slots", {
            billingMode: "PAY_PER_REQUEST",
            hashKey: "id",
            attributes: [{ name: "id", type: "S" }],
        });
        this.measurementsTable = new aws.dynamodb.Table("measurements", {
            billingMode: "PAY_PER_REQUEST",
            hashKey: "device_id",
            rangeKey: "ts",
            attributes: [
                { name: "device_id", type: "S" },
                { name: "ts", type: "S" },
            ],
        });
        return {
            env: {
                DEVICES_TABLE: this.devicesTable.name,
                SLOTS_TABLE: this.slotsTable.name,
                MEASUREMENTS_TABLE: this.measurementsTable.name,
            },
            resources: [this.devicesTable, this.slotsTable, this.measurementsTable],
        };
    }

    objectStore(): ComponentResult {
        this.bucket = new aws.s3.BucketV2("config", { forceDestroy: true });
        const access = new aws.s3.BucketPublicAccessBlock("config-access", {
            bucket: this.bucket.id,
            blockPublicAcls: false,
            blockPublicPolicy: false,
            ignorePublicAcls: false,
            restrictPublicBuckets: false,
        });
        new aws.s3.BucketPolicy("config-policy", {
            bucket: this.bucket.id,
            policy: pulumi.jsonStringify({
                Version: "2012-10-17",
                Statement: [{
                    Sid: "AllowPublicReadForObjects",
                    Effect: "Allow",
                    Principal: "*",
                    Action: "s3:GetObject",
                    Resource: pulumi.interpolate`${this.bucket.arn}/*`,
                }],
            }),
        }, { dependsOn: [access] });

        return {
            env: { S3_BUCKET: this.bucket.bucket },
            resources: [this.bucket],
        };
    }

    broker(_dependsOn: pulumi.Resource[]): BrokerResult {
        this.thingType = new aws.iot.ThingType("controller-type", { name: "AirAlertController" });
        this.iotPolicy = new aws.iot.Policy("controller-policy", {
            name: "airalertcontrollerpolicy",
            policy: pulumi.jsonStringify({
                Version: "2012-10-17",
                Statement: [
                    { Effect: "Allow", Action: "iot:Connect", Resource: "*" },
                    {
                        Effect: "Allow",
                        Action: ["iot:Publish", "iot:Subscribe", "iot:Receive"],
                        Resource: "*",
                    },
                    {
                        Effect: "Allow",
                        Action: ["iot:GetThingShadow", "iot:UpdateThingShadow"],
                        Resource: "*",
                    },
                ],
            }),
        });

        const endpoint = aws.iot.getEndpointOutput({ endpointType: "iot:Data-ATS" });
        return {
            env: {
                IOT_THING_TYPE: this.thingType.name,
                IOT_POLICY_NAME: this.iotPolicy.name,
            },
            resources: [this.thingType, this.iotPolicy],
            device: { host: endpoint.endpointAddress, port: 8883, useTls: true },
        };
    }

    auth(_dependsOn: pulumi.Resource[]): AuthResult {
        this.userPool = new aws.cognito.UserPool("users", {
            usernameAttributes: ["email"],
            autoVerifiedAttributes: ["email"],
        });
        new aws.cognito.UserPoolClient("webpanel", {
            userPoolId: this.userPool.id,
            generateSecret: false,
            explicitAuthFlows: ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
        });

        const issuer = pulumi.interpolate`https://cognito-idp.${cfg.awsRegion}.amazonaws.com/${this.userPool.id}`;
        return {
            env: { OIDC_ISSUER: issuer },
            resources: [this.userPool],
            issuer,
        };
    }

    compute(wiring: ServiceWiring): ComputeResult {
        const role = this.lambdaRole();

        const api = new aws.lambda.Function("api", {
            runtime: "nodejs20.x",
            handler: "index.handler",
            code: new pulumi.asset.FileArchive("dist/aws/api"),
            role: role.arn,
            timeout: 30,
            environment: { variables: wiring.apiEnv },
        }, { dependsOn: wiring.dependsOn });

        const ingest = new aws.lambda.Function("ingest", {
            runtime: "nodejs20.x",
            handler: "index.handler",
            code: new pulumi.asset.FileArchive("dist/aws/ingest"),
            role: role.arn,
            // Must exceed a controller's interval (the handler sleeps before re-triggering).
            timeout: 300,
            environment: { variables: wiring.ingestEnv },
        }, { dependsOn: wiring.dependsOn });

        const apiUrl = this.restApi(api);
        this.iotRule(ingest);

        return { apiUrl, resources: [api, ingest] };
    }

    /** Lambda execution role with access to DynamoDB, S3 and IoT. */
    private lambdaRole(): aws.iam.Role {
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
                        Resource: [
                            this.devicesTable.arn,
                            this.slotsTable.arn,
                            this.measurementsTable.arn,
                        ],
                    },
                    {
                        Effect: "Allow",
                        Action: ["s3:PutObject", "s3:DeleteObject"],
                        Resource: pulumi.interpolate`${this.bucket.arn}/*`,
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
    private restApi(fn: aws.lambda.Function): pulumi.Output<string> {
        const api = new aws.apigateway.RestApi("api", { name: "AirAlertApi" });
        const authorizer = new aws.apigateway.Authorizer("cognito", {
            restApi: api.id,
            type: "COGNITO_USER_POOLS",
            providerArns: [this.userPool.arn],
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

    /** IoT rule delivering `+/sensor` measurements to the ingest Lambda. */
    private iotRule(fn: aws.lambda.Function): void {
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
}
