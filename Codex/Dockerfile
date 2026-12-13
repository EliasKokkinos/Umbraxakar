# The Codex for the Umbrel: the built app plus its dependency-free server.
# Build the app first (npm run build:player); "Deploy to Umbrel.bat" does both.
FROM node:24-alpine

WORKDIR /app
COPY dist/codex/browser ./browser
COPY tools/serve.mjs tools/cf-access.mjs ./

ENV APP_DIR=/app/browser \
    HOST=0.0.0.0 \
    PORT=7402

# No volume and no DATA_DIR. The roster is generated from the archive at build time and
# the Forge records nothing, so this container is stateless: nothing here needs backing up.
USER node
EXPOSE 7402

HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:7402/api/health || exit 1
CMD ["node", "serve.mjs"]
