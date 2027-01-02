# SheCozy web: the storefront (Angular SSR served by Node) and the admin dashboard under /admin.
# Proxies /api and /media to the API container.
FROM node:22-bookworm-slim AS build
ENV NG_CLI_ANALYTICS=false \
    NG_BUILD_OPTIMIZE_CHUNKS=false \
    NODE_OPTIONS="--max-old-space-size=4096"
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund --prefer-offline \
      --maxsockets=5 \
      --fetch-retries=5 \
      --fetch-retry-mintimeout=20000 \
      --fetch-retry-maxtimeout=120000 \
      --fetch-timeout=300000
COPY web/ .
RUN npx ng build storefront --configuration production && npx ng build admin --configuration production

FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=8080 \
    SC_API_ORIGIN=http://api:8000
WORKDIR /app
COPY --from=build /app/dist/storefront ./dist/storefront
COPY --from=build /app/dist/admin/browser ./dist/admin/browser
COPY web/entrypoint.sh ./entrypoint.sh
RUN chmod +x /app/entrypoint.sh
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:${PORT}/ >/dev/null || exit 1
CMD ["/app/entrypoint.sh"]
