# Optional self-hosted static deployment; Render serves ./dist without a container.
FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG PUBLIC_SITE_URL=https://example.com
ARG PUBLIC_API_BASE_URL=
ARG PUBLIC_CONTACT_EMAIL=
ARG PUBLIC_CONTACT_PHONE=
ARG PUBLIC_MAILING_ADDRESS=
ENV PUBLIC_SITE_URL=$PUBLIC_SITE_URL PUBLIC_API_BASE_URL=$PUBLIC_API_BASE_URL \
    PUBLIC_CONTACT_EMAIL=$PUBLIC_CONTACT_EMAIL PUBLIC_CONTACT_PHONE=$PUBLIC_CONTACT_PHONE \
    PUBLIC_MAILING_ADDRESS=$PUBLIC_MAILING_ADDRESS
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /app/dist /srv
EXPOSE 80 443
