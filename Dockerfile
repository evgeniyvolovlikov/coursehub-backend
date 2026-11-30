# ==========================================
# 1. Полные зависимости (для сборки и миграций)
# ==========================================
# Та же мажорная версия Node, что локально (24): одинаковое поведение npm/pnpm и рантайма
FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.7.0 --activate
WORKDIR /app
# Зеркало бинарников Prisma (schema-engine качается при pnpm install и prisma generate).
# binaries.prisma.sh из России иногда отвечает ETIMEDOUT — тогда сборку запускают с
#   PRISMA_ENGINES_MIRROR=https://registry.npmmirror.com/-/binary/prisma
# в .env репозитория деплоя. Пусто (по умолчанию) — Prisma качает со своего адреса.
# Наследуют стадии deps, builder, prod-deps и migrate; в финальный образ не попадает.
ARG PRISMA_ENGINES_MIRROR=
ENV PRISMA_ENGINES_MIRROR=${PRISMA_ENGINES_MIRROR}

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma/
RUN pnpm install --frozen-lockfile

# ==========================================
# 2. Сборка приложения
# ==========================================
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm prisma generate
RUN pnpm build
# Сборка должна дать точку входа (SWC кладёт файлы в dist/src, tsc — в dist)
RUN test -f dist/src/main.js || test -f dist/main.js

# ==========================================
# 3. Только production-зависимости
# ==========================================
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma/
# --ignore-scripts: скрипт prepare (husky) — dev-зависимость, в prod-установке его нет,
# и pnpm падал «husky: not found». Prisma Client копируется из builder ниже
RUN pnpm install --prod --frozen-lockfile --ignore-scripts

# ==========================================
# 4. Образ миграций: docker compose --profile tools run --rm migrate
# ==========================================
FROM builder AS migrate
ENV NODE_ENV=production
CMD ["pnpm", "prisma", "migrate", "deploy"]

# ==========================================
# 5. Финальный production-образ (должен быть последним: это цель по умолчанию)
# ==========================================
FROM node:24-alpine AS production
ENV NODE_ENV=production

RUN addgroup -g 1001 -S nestjs && \
	adduser -u 1001 -S nestjs -G nestjs

WORKDIR /app

COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
# Сгенерированный Prisma Client кладём явно: prod-install его не создаёт
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/assets ./assets

# Образ не должен собраться без сгенерированного клиента
RUN test -d node_modules/.prisma/client && [ -n "$(ls -A node_modules/.prisma/client)" ]

RUN chown -R nestjs:nestjs /app
USER nestjs

EXPOSE 3000

# Liveness: процесс отвечает. Готовность (БД) проверяется деплоем через /api/health/ready
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

CMD ["sh", "-c", "exec node \"$(test -f dist/main.js && echo dist/main.js || echo dist/src/main.js)\""]
