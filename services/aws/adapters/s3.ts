import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { ObjectStore } from "@airalert/core";
import { awsConfig } from "../config.ts";

/**
 * S3 adapter implementing the {@link ObjectStore} port (AWS platform). The
 * bucket + public-read policy are provisioned by Pulumi, so `ensureReady` is a
 * no-op. Credentials come from the Lambda's IAM role.
 */
export class S3ObjectStore implements ObjectStore {
    private readonly s3 = new S3Client({ region: awsConfig.region });

    ensureReady(): Promise<void> {
        return Promise.resolve();
    }

    async putConfigArchive(key: string, body: Uint8Array): Promise<string> {
        await this.s3.send(
            new PutObjectCommand({
                Bucket: awsConfig.bucket,
                Key: key,
                Body: body,
                ContentType: "application/zip",
            }),
        );
        return `https://${awsConfig.bucket}.s3.${awsConfig.region}.amazonaws.com/${key}`;
    }

    async deleteObject(key: string): Promise<void> {
        if (!key) return;
        await this.s3.send(new DeleteObjectCommand({ Bucket: awsConfig.bucket, Key: key }));
    }

    keyFromUrl(url: string): string | null {
        try {
            return new URL(url).pathname.replace(/^\/+/, "") || null;
        } catch {
            return null;
        }
    }
}
