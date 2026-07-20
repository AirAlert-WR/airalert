import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Context, Next } from "hono";
import { authConfig } from "../../common/config.ts";

/**
 * OIDC bearer-token middleware (Keycloak). Validates the `Authorization`
 * header against the issuer's JWKS. Replaces the former API Gateway Cognito
 * authorizer.
 *
 * When `AUTH_ENABLED` is false the middleware is a no-op (local dev only).
 */

const JWKS = authConfig.enabled
    ? createRemoteJWKSet(new URL(`${authConfig.issuer.replace(/\/+$/, "")}/protocol/openid-connect/certs`))
    : null;

export async function requireAuth(c: Context, next: Next): Promise<Response | void> {
    if (!authConfig.enabled || !JWKS) return await next();

    const header = c.req.header("Authorization") ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
        return c.json({ message: "Missing or malformed bearer token" }, 401);
    }

    try {
        const { payload } = await jwtVerify(token, JWKS, {
            issuer: authConfig.issuer,
            audience: authConfig.audience,
        });
        c.set("user", payload);
        return await next();
    } catch (_e) {
        return c.json({ message: "Invalid or expired token" }, 401);
    }
}
