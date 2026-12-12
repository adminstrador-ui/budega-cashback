FROM node:22-alpine
RUN apk add --no-cache openssl && corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --filter @budega/api... --filter @budega/shared \
 && pnpm --filter @budega/shared build \
 && pnpm --filter @budega/api prisma:generate \
 && pnpm --filter @budega/api build
WORKDIR /repo/apps/api
# aplica as tabelas, cria os dados de exemplo (só na primeira vez) e sobe a API
CMD ["sh", "-c", "npx prisma migrate deploy && npx ts-node prisma/seed.ts && node dist/main.js"]
