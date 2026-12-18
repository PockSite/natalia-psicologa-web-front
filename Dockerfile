# Node 22.23.4: trust store parcheado, sin las CAs de eMudhra comprometidas (CVE-2026-111943)
FROM node:22.23.4-slim AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --legacy-peer-deps
COPY . .
# Build de producción: minificado, tree-shaking, sin source maps y con hash en los nombres
# (nginx.conf cachea un año los archivos con hash). Antes se usaba "development".
RUN npm run build -- --configuration production

FROM nginx:alpine
# Bundle de CAs actualizado (retira CAs de eMudhra comprometidas, CVE-2026-111943)
RUN apk upgrade --no-cache ca-certificates ca-certificates-bundle
COPY --from=builder /app/dist/my-landing /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Config runtime: template + script que genera assets/config.json al arrancar
COPY config.template.json /usr/share/nginx/html/assets/config.template.json
COPY docker-entrypoint.d/40-envsubst-config.sh /docker-entrypoint.d/40-envsubst-config.sh
RUN chmod +x /docker-entrypoint.d/40-envsubst-config.sh

EXPOSE 80
