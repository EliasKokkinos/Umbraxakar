# Chaos Maps for the Umbrel: the built app plus its dependency-free server.
# Build the app first (npm run build); "Deploy to Umbrel.bat" does both.
FROM node:24-alpine

WORKDIR /app
COPY dist/chaos-maps/browser ./browser
COPY tools/serve.mjs ./serve.mjs

ENV APP_DIR=/app/browser \
    HOST=0.0.0.0 \
    PORT=7401

# No volume and no DATA_DIR. Every grid preset and the library folder live in the
# browser, so this container is stateless: nothing here needs backing up.
USER node
EXPOSE 7401

HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:7401/api/health || exit 1
CMD ["node", "serve.mjs"]
