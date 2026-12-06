# Build with Node, serve with nginx. The final image holds static files and a
# web server: no Node, no node_modules, nothing that can execute JavaScript on
# the server side.

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# build-only, not build: "npm run build" also runs vue-tsc, and type checking
# belongs to CI, where a failure is a reported job rather than a broken image.
RUN npm run build-only

FROM nginx:1.27-alpine AS production
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
