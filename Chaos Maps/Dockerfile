# Chaos Maps for the Umbrel: the built app plus its dependency-free server.
# Build the app first (npm run build); "Deploy to Umbrel.bat" does both.
FROM node:24-alpine

WORKDIR /app
COPY dist/chaos-maps/browser ./browser
COPY tools/serve.mjs tools/cf-access.mjs ./

ENV APP_DIR=/app/browser \
    HOST=0.0.0.0 \
    PORT=7401

# No DATA_DIR by default: without one the server is static and the app keeps everything
# in the browser. The Umbrel app's compose sets DATA_DIR=/data and mounts a volume there,
# which turns on the sessions API (see deploy/UMBREL-STORE-CHANGES.md).
USER node
EXPOSE 7401

HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:7401/api/health || exit 1
CMD ["node", "serve.mjs"]
