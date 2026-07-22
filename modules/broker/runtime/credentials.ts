/**
 * Broker credential helpers (platform-neutral).
 *
 * A client authenticates to the broker with a username and a generated
 * password. Only `sha256(salt || password)` plus the salt are stored; the
 * broker (EMQX) is configured with the matching hash algorithm — see
 * `deploy/emqx_config.ts` (`salt_position = prefix`).
 */

function toHex(bytes: Uint8Array): string {
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(byteLength: number): string {
    const buf = new Uint8Array(byteLength);
    crypto.getRandomValues(buf);
    return toHex(buf);
}

/** Generate a fresh device password. */
export function generatePassword(): string {
    return randomHex(24);
}

/** Generate a random salt (hex). */
export function generateSalt(): string {
    return randomHex(8);
}

/** Compute `sha256(salt || password)` as lowercase hex (`salt_position = prefix`). */
export async function hashPassword(salt: string, password: string): Promise<string> {
    const data = new TextEncoder().encode(salt + password);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return toHex(new Uint8Array(digest));
}

/** One-shot: produce a full credential set for a new device. */
export async function newDeviceCredentials(): Promise<{
    password: string;
    salt: string;
    hash: string;
}> {
    const password = generatePassword();
    const salt = generateSalt();
    const hash = await hashPassword(salt, password);
    return { password, salt, hash };
}
