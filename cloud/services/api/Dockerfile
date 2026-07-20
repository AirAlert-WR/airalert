# Build context = repository root.
FROM denoland/deno:2.1.4

WORKDIR /app

# Cache dependencies against the workspace import map first for better layering.
COPY deno.json ./
COPY shared ./shared
COPY cloud/services ./cloud/services

RUN deno cache cloud/services/api/main.ts

EXPOSE 8000
CMD ["run", "-A", "cloud/services/api/main.ts"]
