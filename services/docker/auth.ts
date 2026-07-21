import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Context, Next } from "hono";
import { authConfig } from "./config.ts";

/**
 * Provider-neutral OIDC bearer-token middleware (docker platform's HTTP
 * adapter). Uses OIDC discovery (`<issuer>/.well-known/openid-configuration`)
 * to find the JWKS endpoint and authoritative issuer — works unchanged against
 * FusionAuth, Cognito, Entra, Keycloak. A no-op when `AUTH_ENABLED` is false.
 *
 * On AWS/Azure this concern moves to the managed gateway authorizer, so it
 * rightly lives here in the docker adapter, not in the shared handlers.
 */

type Jwks = ReturnType<typeof createRemoteJWKSet>;
let discovery: Promise<{ jwks: Jwks; issuer: string }> | null = null;

function getDiscovery(): Promise<{ jwks: Jwks; issuer: string }> {
    if (!discovery) {
        discovery = (async () => {
            const base = authConfig.issuer.replace(/\/+$/, "");
            const res = await fetch(`${base}/.well-known/openid-configuration`);
            if (!res.ok) throw new Error(`OIDC discovery failed: HTTP ${res.status}`);
            const doc = await res.json() as { jwks_uri: string; issuer: string };
            return { jwks: createRemoteJWKSet(new URL(doc.jwks_uri)), issuer: doc.issuer };
        })();
        discovery.catch(() => {
            discovery = null; // allow retry if the IdP was not up yet
        });
    }
    return discovery;
}

export async function requireAuth(c: Context, next: Next): Promise<Response | void> {
    if (!authConfig.enabled) return await next();

    const header = c.req.header("Authorization") ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
        return c.json({ message: "Missing or malformed bearer token" }, 401);
    }

    try {
        const { jwks, issuer } = await getDiscovery();
        const { payload } = await jwtVerify(token, jwks, {
            issuer,
            audience: authConfig.audience,
        });
        c.set("user", payload);
        return await next();
    } catch (_e) {
        return c.json({ message: "Invalid or expired token" }, 401);
    }
}
