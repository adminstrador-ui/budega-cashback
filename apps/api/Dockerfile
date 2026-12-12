FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile=false \
 && pnpm --filter @budega/shared build \
 && pnpm --filter @budega/api prisma:generate \
 && pnpm --filter @budega/api build

FROM node:22-alpine
WORKDIR /repo
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
