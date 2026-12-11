# Python Tutor es una aplicación estática: el intérprete (Pyodide) corre en el
# navegador. La imagen compila el sitio con Vite y lo sirve con nginx.
FROM node:22-bookworm-slim AS build

WORKDIR /app

# Capa de dependencias cacheable. patch-package y prepare-runtime necesitan
# node_modules ya instalado, así que los scripts se ejecutan después de copiar el código.
COPY package.json package-lock.json ./
COPY patches ./patches
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY . .
ARG VITE_LOCAL_CATALOG=false
RUN npm run postinstall && npm run build

FROM nginx:1.29-alpine AS serve

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --spider -q http://127.0.0.1/ || exit 1
