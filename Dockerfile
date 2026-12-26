# The hosted Rastro: the collector, serving the built dashboard (docs/NOTES.md, "Hosting").
FROM node:24-slim AS build
WORKDIR /src
RUN npm install -g pnpm@11.24.0
COPY . .
RUN pnpm install --frozen-lockfile --filter 'collector...' --filter 'dashboard...'
RUN pnpm --filter 'collector...' --filter 'dashboard...' build
RUN pnpm --filter collector deploy --prod --legacy /out

FROM node:24-slim
ENV NODE_ENV=production PORT=8080 RASTRO_DB=/data/rastro.sqlite RASTRO_DASHBOARD=/app/dashboard
WORKDIR /app
COPY --from=build /out .
COPY --from=build /src/apps/dashboard/dist ./dashboard
CMD ["node", "dist/server.js"]
