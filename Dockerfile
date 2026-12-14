FROM node:20-alpine

WORKDIR /app

# Install dependencies
COPY package.json package-lock.json* ./
RUN npm install --legacy-peer-deps

# Copy source (excluding .env via .dockerignore)
COPY . .

# Build React SPA into /app/dist
RUN npm run build

# Run Express server (serves both /app/dist and all /api/* routes on PORT 8080)
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["npx", "tsx", "server.ts"]
