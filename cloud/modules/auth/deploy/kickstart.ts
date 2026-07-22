/**
 * Config-as-code: builds the FusionAuth Kickstart document from typed inputs at
 * deploy time — no static `kickstart.json` checked into the repo. Deploy-side
 * only (docker platform).
 *
 * Kickstart provisions the web-panel application and an initial user on first
 * boot. Dev values by default; override for anything real.
 */
export interface KickstartOptions {
    adminEmail: string;
    adminPassword: string;
    apiKey: string;
    applicationId: string;
    redirectUris: string[];
    originUris: string[];
    logoutUrl: string;
}

export function buildKickstart(o: KickstartOptions): string {
    const doc = {
        variables: {
            adminEmail: o.adminEmail,
            adminPassword: o.adminPassword,
            apiKey: o.apiKey,
            applicationId: o.applicationId,
        },
        apiKeys: [
            { key: "#{apiKey}", description: "AirAlert bootstrap key" },
        ],
        requests: [
            {
                method: "POST",
                url: "/api/application/#{applicationId}",
                body: {
                    application: {
                        name: "AirAlert Web Panel",
                        oauthConfiguration: {
                            authorizedRedirectURLs: o.redirectUris,
                            authorizedOriginURLs: o.originUris,
                            logoutURL: o.logoutUrl,
                            enabledGrants: ["authorization_code", "refresh_token"],
                            generateRefreshTokens: true,
                            requireRegistration: true,
                            clientAuthenticationPolicy: "NotRequired",
                            proofKeyForCodeExchangePolicy: "Required",
                        },
                    },
                },
            },
            {
                method: "POST",
                url: "/api/user/registration/",
                body: {
                    user: { email: "#{adminEmail}", password: "#{adminPassword}" },
                    registration: { applicationId: "#{applicationId}" },
                },
            },
        ],
    };
    return JSON.stringify(doc, null, 2) + "\n";
}
