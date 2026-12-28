# The website, for the Lightsail server. The model runs elsewhere (identifier/lambda.Dockerfile).
# Build from the project folder:  docker build -t zetheon-web .
FROM node:22-slim
ENV NEXT_TELEMETRY_DISABLED=1
# Everything runs as the image's ordinary user, not as root.
RUN mkdir -p /app /data && chown node:node /app /data
WORKDIR /app
USER node

# Only the website's own packages: the identifier's are installed with the model.
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node identifier/package.json identifier/package.json
# Downloads are kept between builds, and retried on a slow connection.
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 \
    npm ci --workspaces=false --no-audit --no-fund --fetch-retries=5 --fetch-timeout=600000

COPY --chown=node:node . .
RUN npm run build

# The database and photos live in /data, on the server's disk, so they outlast the container.
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 \
    DATABASE_URL=file:/data/zetheon.db UPLOAD_DIR=/data/uploads
EXPOSE 3000
# Brings the database up to date, then starts the site.
CMD ["sh", "-c", "node_modules/.bin/tsx scripts/setup-db.ts && exec node node_modules/next/dist/bin/next start"]
