# Stage 1: pnpm and the lockfile
FROM node:24-alpine AS base
WORKDIR /app

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV PNPM_CONFIG_STRICT_DEP_BUILDS=false
ENV PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false

RUN corepack enable && corepack prepare pnpm@10.15.0 --activate && pnpm config set store-dir /pnpm/store
COPY package.json pnpm-lock.yaml ./

# Stage 2: Production dependencies only
FROM base AS dependencies
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --prod --frozen-lockfile

# Stage 3: Build the application (including the libs/nest-dataclouder submodule)
FROM base AS builder
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build

# Stage 4: Production image
FROM node:24-alpine AS production
ARG VERSION
ARG GIT_HASH
LABEL version=$VERSION
LABEL git_hash=$GIT_HASH

# Production closes Swagger and unknown origins, and refuses a weak JWT_SECRET (src/common/http-surface.ts)
ENV NODE_ENV=production
WORKDIR /app

COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public

USER node
EXPOSE 7991
CMD [ "node", "dist/main.js" ]
