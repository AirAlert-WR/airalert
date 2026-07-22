# Build context = repository root. Two stages: build the SPA with Deno+Vite,
# then serve the static bundle with nginx. The VITE_* build args are baked in at
# build time (Vite resolves them into the bundle — there is no server runtime).
FROM denoland/deno:2.1.4 AS build
WORKDIR /app

# The frontend imports @airalert/shared via ../../../../shared/src/mod.ts.
COPY shared ./shared
COPY cloud/modules/frontend/runtime ./cloud/modules/frontend/runtime

WORKDIR /app/cloud/modules/frontend/runtime

ARG VITE_API_URL
ARG VITE_OIDC_ISSUER
ARG VITE_OIDC_CLIENT_ID
ARG VITE_OIDC_REDIRECT
ENV VITE_API_URL=$VITE_API_URL \
    VITE_OIDC_ISSUER=$VITE_OIDC_ISSUER \
    VITE_OIDC_CLIENT_ID=$VITE_OIDC_CLIENT_ID \
    VITE_OIDC_REDIRECT=$VITE_OIDC_REDIRECT

RUN deno task build

FROM nginx:1.27-alpine
COPY --from=build /app/cloud/modules/frontend/runtime/dist /usr/share/nginx/html
# SPA history fallback: unknown paths serve index.html so client routing works.
RUN printf 'server {\n  listen 80;\n  root /usr/share/nginx/html;\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n' \
    > /etc/nginx/conf.d/default.conf
EXPOSE 80
