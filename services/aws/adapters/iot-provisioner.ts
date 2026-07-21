import {
    AttachPolicyCommand,
    AttachThingPrincipalCommand,
    CreateKeysAndCertificateCommand,
    CreateThingCommand,
    DeleteCertificateCommand,
    DeleteThingCommand,
    DescribeEndpointCommand,
    DetachThingPrincipalCommand,
    IoTClient,
    ListThingPrincipalsCommand,
    UpdateCertificateCommand,
} from "@aws-sdk/client-iot";
import { buildConfigArchive, type DeviceProvisioner, type ProvisionResult } from "@airalert/core";
import { awsConfig } from "../config.ts";

/** Amazon Root CA 1 — bundled so devices can verify the IoT Core endpoint. */
const AMAZON_ROOT_CA_1 = `-----BEGIN CERTIFICATE-----
MIIDQTCCAimgAwIBAgITBmyfz5m/jAo54vB4ikPmljZbyjANBgkqhkiG9w0BAQsF
ADA5MQswCQYDVQQGEwJVUzEPMA0GA1UEChMGQW1hem9uMRkwFwYDVQQDExBBbWF6
b24gUm9vdCBDQSAxMB4XDTE1MDUyNjAwMDAwMFoXDTM4MDExNzAwMDAwMFowOTEL
MAkGA1UEBhMCVVMxDzANBgNVBAoTBkFtYXpvbjEZMBcGA1UEAxMQQW1hem9uIFJv
b3QgQ0EgMTCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBALJ4gHHKeNXj
ca9HgFB0fW7Y14h29Jlo91ghYPl0hAEvrAIthtOgQ3pOsqTQNroBvo3bSMgHFzZM
9O6II8c+6zf1tRn4SWiw3te5djgdYZ6k/oI2peVKVuRF4fn9tBb6dNqcmzU5L/qw
IFAGbHrQgLKm+a/sRxmPUDgH3KKHOVj4utWp+UhnMJbulHheb4mjUcAwhmahRWa6
VOujw5H5SNz/0egwLX0tdHA114gk957EWW67c4cX8jJGKLhD+rcdqsq08p8kDi1L
93FcXmn/6pUCyziKrlA4b9v7LWIbxcceVOF34GfID5yHI9Y/QCB/IIDEgEw+OyQm
jgSubJrIqg0CAwEAAaNCMEAwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMC
AYYwHQYDVR0OBBYEFIQYzIU07LwMlJQuCFmcx7IQTgoIMA0GCSqGSIb3DQEBCwUA
A4IBAQCY8jdaQZChGsV2USggNiMOruYou6r4lK5IpDB/G/wkjUu0yKGX9rbxenDI
U5PMCCjjmCXPI6T53iHTfIUJrU6adTrCC2qJeHZERxhlbI1Bjjt/msv0tadQ1wUs
N+gDS63pYaACbvXy8MWy7Vu33PqUXHeeE6V/Uq2V8viTO96LXFvKWlJbYK8U90vv
o/ufQJVtMVT8QtPHRh8jrdkPSHCa2XV4cdFyQzR1bldZwgJcJmApzyMZFo6IQ6XU
5MsI+yMRQ+hDKXJioaldXgjUkK642M4UwtBV8ob2xJNDd2ZhwLnoQdeXeGADbkpy
rqXRfboQnoZsG4q5WTP468SQvvG5
-----END CERTIFICATE-----`;

/**
 * AWS IoT Core device provisioner: creates a Thing + X.509 certificate, attaches
 * the controller policy, and builds a mutual-TLS `config.toml` archive
 * containing the certificate, private key and root CA.
 */
export class AwsIotProvisioner implements DeviceProvisioner {
    private readonly iot = new IoTClient({ region: awsConfig.region });

    async provision(controllerId: string): Promise<ProvisionResult> {
        await this.iot.send(
            new CreateThingCommand({ thingName: controllerId, thingTypeName: awsConfig.iotThingType }),
        );

        const cert = await this.iot.send(new CreateKeysAndCertificateCommand({ setAsActive: true }));
        await this.iot.send(
            new AttachThingPrincipalCommand({
                thingName: controllerId,
                principal: cert.certificateArn!,
            }),
        );
        await this.iot.send(
            new AttachPolicyCommand({ policyName: awsConfig.iotPolicyName, target: cert.certificateArn! }),
        );

        const endpoint = await this.iot.send(
            new DescribeEndpointCommand({ endpointType: "iot:Data-ATS" }),
        );

        const configArchive = await buildConfigArchive({
            username: "",
            password: "",
            path_RootCA: "certs/rootCA.pem",
            path_Certificate: "certs/certificate.pem.crt",
            path_PrivateKey: "certs/private.pem.key",
            use_tls: true,
            host: endpoint.endpointAddress!,
            port: awsConfig.deviceMqttPort,
            id: controllerId,
        }, {
            "certs/certificate.pem.crt": cert.certificatePem!,
            "certs/private.pem.key": cert.keyPair!.PrivateKey!,
            "certs/rootCA.pem": AMAZON_ROOT_CA_1,
        });

        return { configArchive };
    }

    async deprovision(controllerId: string): Promise<void> {
        const principals = await this.iot.send(
            new ListThingPrincipalsCommand({ thingName: controllerId }),
        );
        for (const principal of principals.principals ?? []) {
            await this.iot.send(
                new DetachThingPrincipalCommand({ thingName: controllerId, principal }),
            );
            const certificateId = principal.split("/").pop();
            if (certificateId) {
                await this.iot.send(
                    new UpdateCertificateCommand({ certificateId, newStatus: "INACTIVE" }),
                );
                await this.iot.send(
                    new DeleteCertificateCommand({ certificateId, forceDelete: true }),
                );
            }
        }
        await this.iot.send(new DeleteThingCommand({ thingName: controllerId }));
    }
}
