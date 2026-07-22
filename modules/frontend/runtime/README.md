# frontend

The AirAlert web dashboard — **Deno + Vite + SolidJS + Kobalte + Corvu**. A lean
SPA that talks to the cloud's REST API and validates responses with the same
`@airalert/shared` Zod schemas the backend uses.

Runs on Deno like the rest of the stack (Vite executes under Deno; the folder is
a standalone Deno project with its own `node_modules` for Vite).

| Area | Notes |
|------|-------|
| `src/api.ts` | typed fetch client (Zod-validated), attaches the OIDC bearer token |
| `src/auth.ts` | optional OIDC login (authorization code + PKCE, discovery-based) |
| `src/components/Chart.tsx` | dependency-free SVG line chart (one line per controller) |
| `src/components/ControllerDialog.tsx` | add/edit dialog (Corvu) |
| `src/pages/*` | Controllers (CRUD), Analytics (Kobalte tabs + chart), About |

## Develop

```bash
cp .env.example .env        # point VITE_API_URL at the API
deno task dev               # Vite dev server on :5173
deno task build             # production build -> dist/
```

Configuration is via Vite env (`VITE_*`, see `.env.example`). Auth stays off
until `VITE_OIDC_ISSUER` + `VITE_OIDC_CLIENT_ID` are set — matching the docker
platform's `AUTH_ENABLED=false` default. When set, it runs the OIDC PKCE flow
against FusionAuth (docker) or Cognito (AWS) alike.
