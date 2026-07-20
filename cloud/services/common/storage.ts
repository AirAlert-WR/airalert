import {
    CreateBucketCommand,
    DeleteObjectCommand,
    HeadBucketCommand,
    PutBucketPolicyCommand,
    PutObjectCommand,
    S3Client,
} from "@aws-sdk/client-s3";
import { storageConfig } from "./config.ts";

/**
 * S3-compatible object storage client (MinIO by default, but works against any
 * S3 endpoint). Replaces the former direct AWS S3 usage for device config
 * archives.
 */
const s3 = new S3Client({
    endpoint: storageConfig.endpoint,
    region: storageConfig.region,
    forcePathStyle: storageConfig.forcePathStyle,
    credentials: {
        accessKeyId: storageConfig.accessKeyId,
        secretAccessKey: storageConfig.secretAccessKey,
    },
});

/**
 * Ensure the config bucket exists and allows public read of its objects
 * (device config archives are fetched anonymously by controllers). Idempotent —
 * called on API start. Mirrors the former public-read S3 bucket policy.
 */
export async function ensureBucket(): Promise<void> {
    try {
        await s3.send(new HeadBucketCommand({ Bucket: storageConfig.bucket }));
    } catch {
        await s3.send(new CreateBucketCommand({ Bucket: storageConfig.bucket }));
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
    await s3.send(
        new PutBucketPolicyCommand({
            Bucket: storageConfig.bucket,
            Policy: JSON.stringify(policy),
        }),
    );
}

/** Upload a device config archive and return its publicly reachable URL. */
export async function putConfigArchive(key: string, body: Uint8Array): Promise<string> {
    await s3.send(
        new PutObjectCommand({
            Bucket: storageConfig.bucket,
            Key: key,
            Body: body,
            ContentType: "application/zip",
        }),
    );
    return publicUrl(key);
}

/** Delete a stored object (no-op-safe if the key is empty). */
export async function deleteObject(key: string): Promise<void> {
    if (!key) return;
    await s3.send(new DeleteObjectCommand({ Bucket: storageConfig.bucket, Key: key }));
}

/** Build the public download URL for an object key (path-style). */
export function publicUrl(key: string): string {
    const base = storageConfig.publicEndpoint.replace(/\/+$/, "");
    return `${base}/${storageConfig.bucket}/${key}`;
}

/** Extract the object key from a public URL produced by {@link publicUrl}. */
export function keyFromUrl(url: string): string | null {
    try {
        const path = new URL(url).pathname.replace(/^\/+/, "");
        const prefix = `${storageConfig.bucket}/`;
        return path.startsWith(prefix) ? path.slice(prefix.length) : path;
    } catch {
        return null;
    }
}
