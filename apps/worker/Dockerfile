# Worker image: Node + ffmpeg. Build from the REPO ROOT:  docker build -f apps/worker/Dockerfile -t sr-worker .
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app
COPY . .
# Installs only the worker and the packages it imports (shared, scoring).
RUN pnpm install --frozen-lockfile --filter @sr/worker...
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
USER node
CMD ["pnpm", "--filter", "@sr/worker", "start"]
