# syntax=docker/dockerfile:1.6
FROM node:20-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:20-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.app.json tsconfig.json ./
COPY src ./src
COPY public ./public
RUN npm run build

FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package.json ./package.json
COPY vite.config.ts ./vite.config.ts
COPY public ./public
CMD ["npx", "serve", "-s", "dist"]
