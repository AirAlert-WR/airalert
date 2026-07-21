import {
    CreateBucketCommand,
    DeleteObjectCommand,
    HeadBucketCommand,
    PutBucketPolicyCommand,
    PutObjectCommand,
    S3Client,
} from "@aws-sdk/client-s3";
import type { ObjectStore } from "@airalert/core";
import { storageConfig } from "../config.ts";

/**
 * S3-compatible object store (MinIO). The same adapter works against AWS S3 by
 * pointing the endpoint/credentials elsewhere.
 */
export class MinioObjectStore implements ObjectStore {
    private readonly s3 = new S3Client({
        endpoint: storageConfig.endpoint,
        region: storageConfig.region,
        forcePathStyle: storageConfig.forcePathStyle,
        credentials: {
            accessKeyId: storageConfig.accessKeyId,
            secretAccessKey: storageConfig.secretAccessKey,
        },
    });

    async ensureReady(): Promise<void> {
        try {
            await this.s3.send(new HeadBucketCommand({ Bucket: storageConfig.bucket }));
        } catch {
            await this.s3.send(new CreateBucketCommand({ Bucket: storageConfig.bucket }));
        }
        const policy = {
            Version: "2012-10-17",
            Statement: [{
                Sid: "AllowPublicReadForObjects",
                Effect: "Allow",
                Principal: "*",
                Action: "s3:GetObject",
                Resource: `arn:aws:s3:::${storageConfig.bucket}/*`,
            }],
        };
        await this.s3.send(
            new PutBucketPolicyCommand({
                Bucket: storageConfig.bucket,
                Policy: JSON.stringify(policy),
            }),
        );
    }

    async putConfigArchive(key: string, body: Uint8Array): Promise<string> {
        await this.s3.send(
            new PutObjectCommand({
                Bucket: storageConfig.bucket,
                Key: key,
                Body: body,
                ContentType: "application/zip",
            }),
        );
        return this.publicUrl(key);
    }

    async deleteObject(key: string): Promise<void> {
        if (!key) return;
        await this.s3.send(new DeleteObjectCommand({ Bucket: storageConfig.bucket, Key: key }));
    }

    keyFromUrl(url: string): string | null {
        try {
            const path = new URL(url).pathname.replace(/^\/+/, "");
            const prefix = `${storageConfig.bucket}/`;
            return path.startsWith(prefix) ? path.slice(prefix.length) : path;
        } catch {
            return null;
        }
    }

    private publicUrl(key: string): string {
        const base = storageConfig.publicEndpoint.replace(/\/+$/, "");
        return `${base}/${storageConfig.bucket}/${key}`;
    }
}
