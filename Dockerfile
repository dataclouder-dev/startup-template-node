# Stage 1: Build the application
FROM node:24-alpine AS builder
WORKDIR /app

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV PNPM_CONFIG_STRICT_DEP_BUILDS=false
ENV PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false

RUN corepack enable && corepack prepare pnpm@10.15.0 --activate

# Copy package files and install dependencies
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile

# Copy the rest of the application source code (including libs/nest-dataclouder submodule)
COPY . .

# Build, then drop development dependencies to keep the image small
RUN pnpm run build
RUN pnpm prune --prod

# Stage 2: Production image
FROM node:24-alpine AS production
ARG VERSION
ARG GIT_HASH
LABEL version=$VERSION
LABEL git_hash=$GIT_HASH

# Production closes Swagger and unknown origins, and refuses a weak JWT_SECRET (src/common/http-surface.ts)
ENV NODE_ENV=production
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public

USER node
EXPOSE 7991
CMD [ "node", "dist/main.js" ]
