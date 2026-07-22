import { config } from "./config.ts";

/**
 * Minimal provider-neutral OIDC login (authorization code + PKCE), discovered
 * from the issuer. Active only when an issuer + client id are configured;
 * otherwise the app runs without auth (docker default has AUTH_ENABLED=false).
 */

let accessToken: string | null = globalThis.sessionStorage?.getItem("airalert.token") ?? null;

function base64url(buf: ArrayBuffer): string {
    return btoa(String.fromCharCode(...new Uint8Array(buf)))
        .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomString(len = 64): string {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    return base64url(arr.buffer).slice(0, len);
}
async function sha256(input: string): Promise<ArrayBuffer> {
    return await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
}

interface Discovery {
    authorization_endpoint: string;
    token_endpoint: string;
}
async function discover(): Promise<Discovery> {
    const res = await fetch(`${config.oidc.issuer}/.well-known/openid-configuration`);
    if (!res.ok) throw new Error("OIDC discovery failed");
    return await res.json();
}

export const auth = {
    get enabled(): boolean {
        return config.authEnabled;
    },
    get token(): string | null {
        return accessToken;
    },
    isAuthenticated(): boolean {
        return !config.authEnabled || !!accessToken;
    },

    async login(): Promise<void> {
        const doc = await discover();
        const verifier = randomString();
        sessionStorage.setItem("airalert.pkce", verifier);
        const params = new URLSearchParams({
            response_type: "code",
            client_id: config.oidc.clientId,
            redirect_uri: config.oidc.redirectUri,
            scope: "openid profile email",
            code_challenge: base64url(await sha256(verifier)),
            code_challenge_method: "S256",
        });
        globalThis.location.href = `${doc.authorization_endpoint}?${params}`;
    },

    /** Complete the `?code=…` redirect. Returns true if a login finished. */
    async handleRedirect(): Promise<boolean> {
        const params = new URLSearchParams(globalThis.location.search);
        const code = params.get("code");
        const verifier = sessionStorage.getItem("airalert.pkce");
        if (!code || !verifier) return false;

        const doc = await discover();
        const res = await fetch(doc.token_endpoint, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                grant_type: "authorization_code",
                code,
                redirect_uri: config.oidc.redirectUri,
                client_id: config.oidc.clientId,
                code_verifier: verifier,
            }),
        });
        if (!res.ok) throw new Error("Token exchange failed");
        const tok = await res.json() as { access_token: string };
        accessToken = tok.access_token;
        sessionStorage.setItem("airalert.token", accessToken);
        sessionStorage.removeItem("airalert.pkce");
        globalThis.history.replaceState({}, "", globalThis.location.pathname);
        return true;
    },

    logout(): void {
        accessToken = null;
        sessionStorage.removeItem("airalert.token");
        globalThis.location.reload();
    },
};
