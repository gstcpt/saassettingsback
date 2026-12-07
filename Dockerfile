# Console SaaS — back (NestJS + Prisma)
FROM node:26.13.1-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.15.0 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm prisma:generate && pnpm build && pnpm prune --prod

FROM node:26.13.1-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=9020
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 9020
CMD ["node", "dist/main.js"]
