# Multi-stage, and the stage matters: docker-compose.yml asks for
# "development" so the source stays mounted and nest watches it, while a plain
# "docker build" produces the production image.
#
# bookworm-slim, not alpine: the CI job runs node:24-bookworm, and bcrypt is a
# native module. Building it against musl in CI and glibc here, or the reverse,
# is the kind of difference that only shows up in production.

FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package*.json ./

# Dev image: every dependency, sources mounted over /app/src by Compose, and
# the Nest watcher recompiling on change.
FROM base AS development
RUN npm ci
COPY . .
EXPOSE 3000
CMD ["npm", "run", "start:dev"]

# Compile once, in a stage whose node_modules never reaches the final image.
FROM base AS build
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS production
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
# --omit=dev leaves out typescript, jest, eslint and the rest: they are build
# tools, and shipping them only widens what an attacker can reach.
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
EXPOSE 3000
# node directly, not "npm run": npm would sit between the init system and the
# process, swallowing the SIGTERM that Nest needs to shut down cleanly.
CMD ["node", "dist/main"]
