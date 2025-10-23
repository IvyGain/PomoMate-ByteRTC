# Multi-stage build for production optimization
FROM node:18-alpine AS base

# Install dependencies only when needed
FROM base AS deps
# Check https://github.com/nodejs/docker-node/tree/b4117f9333da4138b03a546ec926ef50a31506c3#nodealpine to understand why libc6-compat might be needed.
RUN apk add --no-cache libc6-compat

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY backend/package*.json ./backend/

# Install dependencies
RUN npm ci --only=production && npm cache clean --force

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app

# Copy package files and install all dependencies (including devDependencies)
COPY package*.json ./
COPY backend/package*.json ./backend/
RUN npm ci

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Production image, copy all the files and run the app
FROM base AS runner
WORKDIR /app

# Create a non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nodejs

# Set environment to production
ENV NODE_ENV=production
ENV PORT=3000

# Copy built application
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/backend/dist ./backend/dist
COPY --from=deps --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=deps --chown=nodejs:nodejs /app/backend/node_modules ./backend/node_modules

# Copy package files
COPY --chown=nodejs:nodejs package*.json ./
COPY --chown=nodejs:nodejs backend/package*.json ./backend/

# Copy necessary configuration files
COPY --chown=nodejs:nodejs backend/src/config ./backend/src/config

# Create necessary directories
RUN mkdir -p /app/logs && chown nodejs:nodejs /app/logs
RUN mkdir -p /app/uploads && chown nodejs:nodejs /app/uploads
RUN mkdir -p /app/temp && chown nodejs:nodejs /app/temp

# Switch to non-root user
USER nodejs

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node backend/dist/scripts/health-check.js || exit 1

# Start the application
CMD ["node", "backend/dist/server.js"]

# Labels for better maintainability
LABEL maintainer="PomoMate Team <team@pomomate.com>"
LABEL version="1.0.0"
LABEL description="PomoMate-ByteRTC Backend Application"
LABEL org.opencontainers.image.source="https://github.com/pomomate/pomomate-bytertc"
LABEL org.opencontainers.image.documentation="https://github.com/pomomate/pomomate-bytertc/blob/main/README.md"
LABEL org.opencontainers.image.licenses="MIT"