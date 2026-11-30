# TicketPay as one container: web app (public, $PORT) + API (private, 4000).
# Used by Railway (railway.json) and any Docker host. PostgreSQL and Redis are separate services.
FROM node:22-bookworm-slim

ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1 CI=true
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate

WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile

# NEXT_PUBLIC_* values are fixed at build time. Empty = the browser uses this app's own address.
ARG NEXT_PUBLIC_API_URL=
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN pnpm build:packages \
 && pnpm --filter @ticketpay/api build \
 && pnpm --filter @ticketpay/web build

ENV NODE_ENV=production PORT=3000 API_PORT=4000
EXPOSE 3000
CMD ["node", "infrastructure/deploy/start.mjs"]
