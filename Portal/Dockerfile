# The Portal for the Umbrel: a dependency-free Node server and its few public files.
# No build step. "Deploy to Umbrel.bat" runs the tests and ships it.
FROM node:24-alpine

WORKDIR /app
COPY server/app.mjs server/cf-access.mjs server/cloudflare-api.mjs server/config.mjs server/dev.mjs server/main.mjs server/policy.mjs server/render.mjs ./server/
COPY public ./public

# DATA_DIR holds cf-api-token and config.json, written there by the DM over ssh (README.md,
# "Configuring it"). Nothing secret is baked into the image or set in compose.
ENV DATA_DIR=/data \
    HOST=0.0.0.0 \
    PORT=7404 \
    NODE_NO_WARNINGS=1

RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 7404

HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:7404/api/health || exit 1
CMD ["node", "server/main.mjs"]
