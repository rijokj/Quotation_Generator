# Multi-stage Docker image for Phoenix Aura Express API + Puppeteer PDF Engine (Render)
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Install workspace manifests first for deterministic dependency caching
COPY package.json package-lock.json ./
COPY packages/document-template/package.json ./packages/document-template/
COPY server/package.json ./server/
COPY client/package.json ./client/

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
RUN npm ci --ignore-scripts

COPY assets/fonts ./assets/fonts
COPY packages/document-template ./packages/document-template
COPY server ./server

RUN npm run build:shared && npm run build:server

# Verify every repo font in BUNDLED_FONT_MANIFEST exists before packaging runtime
RUN node -e "import('./packages/document-template/dist/server.js').then(m => { const r = m.verifyBundledFontsExist('/app/assets/fonts'); if (!r.allPresent) { console.error('Missing repo fonts:', r.missingFiles); process.exit(1); } })"

FROM node:22-bookworm-slim AS runtime

WORKDIR /app

# Install system Chromium, fontconfig, and metric-compatible Latin + Arabic font packages
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    fontconfig \
    fonts-crosextra-carlito \
    fonts-liberation \
    fonts-noto-core \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=5000 \
    PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

COPY package.json package-lock.json ./
COPY packages/document-template/package.json ./packages/document-template/
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm ci --omit=dev --ignore-scripts

COPY --from=builder /app/packages/document-template/dist ./packages/document-template/dist
COPY --from=builder /app/server/dist ./server/dist
COPY assets/fonts ./assets/fonts
COPY ["assets/Elegant Navy and Gold Corporate Letterhead (1).png", "./assets/"]
COPY assets/Picture1.jpg ./assets/

# Register bundled TTFs in system fontconfig and FAIL build if any required font is missing
RUN mkdir -p /usr/local/share/fonts/phoenix \
  && cp /app/assets/fonts/*.ttf /usr/local/share/fonts/phoenix/ \
  && fc-cache -fv \
  && fc-list | grep -qi "Carlito" \
  && fc-list | grep -qi "Liberation Sans" \
  && fc-list | grep -qi "Noto Sans Arabic" \
  && node -e "import('./packages/document-template/dist/server.js').then(m => { const r = m.verifyBundledFontsExist('/app/assets/fonts'); if (!r.allPresent) { console.error('Missing repo fonts:', r.missingFiles); process.exit(1); } })"

USER node
EXPOSE 5000

CMD ["node", "server/dist/index.js"]
