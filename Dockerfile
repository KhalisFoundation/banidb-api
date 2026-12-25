# ---------- Build ----------
FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---------- Run ----------
FROM node:24-alpine
WORKDIR /app

# Download the database CA certificate at build time.
# The deploy workflow passes SSL_CA_LINK.
# The application reads the certificate path from SSL_CA.
ARG SSL_CA_LINK
RUN mkdir -p /certs && \
    if [ -n "$SSL_CA_LINK" ]; then \
        wget -qO /certs/azure.pem "$SSL_CA_LINK"; \
    fi

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/dist ./dist

USER node
EXPOSE 3000 3001
CMD ["node", "dist/main.js"]
