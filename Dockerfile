FROM node:22-slim
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build && pnpm prune --prod && chown -R node:node /app

ENV NODE_ENV=production
USER node
EXPOSE 3000
# Migrations run on startup.
CMD ["node", "dist/main"]
