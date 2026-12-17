# Build from the repository root:
#   docker build -f apps/server/Dockerfile -t kapitan-tambay-server .
FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/admin/package.json apps/admin/
COPY apps/storefront/package.json apps/storefront/
RUN npm ci --omit=dev --workspace @kapitan-tambay/server

COPY apps/server/src apps/server/src

USER node
EXPOSE 3000
CMD ["node", "apps/server/src/server.js"]
