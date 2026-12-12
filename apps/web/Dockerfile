FROM node:22-alpine
RUN corepack enable
WORKDIR /repo
COPY . .
ARG NEXT_PUBLIC_API_URL=http://localhost:3333
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
RUN pnpm install --filter @budega/web... --filter @budega/shared \
 && pnpm --filter @budega/shared build \
 && pnpm --filter @budega/web build
WORKDIR /repo/apps/web
CMD ["npx", "next", "start", "-p", "3000"]
