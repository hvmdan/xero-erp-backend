# ---------- deps ----------
FROM node:25-alpine AS deps
RUN apk add --no-cache openssl libc6-compat
# npm 11 is required: the lockfile-backed install fails under npm 10 (EUSAGE / out-of-sync lockfile).
RUN npm install -g npm@11
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci
RUN npx prisma generate

# ---------- build ----------
FROM node:25-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---------- runner ----------
FROM node:25-alpine AS runner
RUN apk add --no-cache openssl libc6-compat curl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=deps /app/node_modules/.prisma ./node_modules/.prisma
COPY package*.json ./
COPY prisma ./prisma
RUN addgroup -S nodejs && adduser -S nodejs -G nodejs
RUN mkdir -p /app/storage && chown nodejs:nodejs /app/storage
USER nodejs
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3001/api/v1/health || exit 1
CMD ["node", "dist/src/main.js"]
