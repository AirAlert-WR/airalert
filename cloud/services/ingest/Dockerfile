# Build context = repository root.
FROM denoland/deno:2.1.4

WORKDIR /app

COPY deno.json ./
COPY shared ./shared
COPY cloud/services ./cloud/services

RUN deno cache cloud/services/ingest/main.ts

CMD ["run", "-A", "cloud/services/ingest/main.ts"]
