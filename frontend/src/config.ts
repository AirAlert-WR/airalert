/** Frontend configuration from Vite env (`VITE_*`). */
export const config = {
    apiUrl: (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/+$/, ""),
    oidc: {
        issuer: (import.meta.env.VITE_OIDC_ISSUER ?? "").replace(/\/+$/, ""),
        clientId: import.meta.env.VITE_OIDC_CLIENT_ID ?? "",
        redirectUri: import.meta.env.VITE_OIDC_REDIRECT ?? globalThis.location?.origin ?? "",
    },
    /** Auth is active only when an OIDC issuer + client are configured. */
    get authEnabled(): boolean {
        return !!(this.oidc.issuer && this.oidc.clientId);
    },
};
