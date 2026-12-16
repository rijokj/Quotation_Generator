# Phoenix Aura Quotation Management & PDF Generator

Mobile-first internal MERN application replacing manual Microsoft Word quotation preparation for **Phoenix Aura Properties LLC** Rental and Sale proposals.

## Architecture Overview

- **`packages/document-template/`**: Single shared source of truth for React A4 layout, strict design tokens (`tokens.css` + `tokens.ts`), Rental/Sale presets, decimal-safe financial engine (`decimal.js`), AED/Fils amount-in-words, and local font manifest (`Carlito`, `Liberation Sans`, `Noto Sans Arabic`).
- **`server/`**: Express + TypeScript REST API, Mongoose models (`users`, `clients`, `properties`, `quotations`, `quotationTemplates`, `senderProfiles`, `companySettings`, `documentAssets`, `referenceCounters`, `auditLogs`), GridFS / S3-R2 persistent storage, atomic `PA-YYYY-MM-XXX` reference generator, and Puppeteer single-page Smart Fit PDF pipeline.
- **`client/`**: React + Vite + Tailwind CSS v4 + React Hook Form + Zod mobile-first app with Desktop 2-column Live A4 Preview and Mobile dedicated preview flow.

## Deployment Topology (Split Architecture)

- **Frontend (`client/`)**: Static build deployed to **Vercel** ([client/vercel.json](client/vercel.json)) or **Netlify** ([client/netlify.toml](client/netlify.toml)) with `VITE_API_BASE_URL` pointing to the Render backend.
- **Backend + Puppeteer (`server/`)**: Deployed as one long-running **Docker** web service on **Render** ([Dockerfile](Dockerfile), [render.yaml](render.yaml)). Puppeteer is never run in serverless functions.
- **Database**: **MongoDB Atlas**.
- **Persistent Assets & PDFs**: Stored in **MongoDB GridFS** (`STORAGE_PROVIDER=gridfs`) or **Cloudflare R2 / S3** (`STORAGE_PROVIDER=r2|s3`)—never on ephemeral local disk.

## Local Development

1. Copy `.env.example` to `.env` and configure `MONGODB_URI`, `JWT_SECRET`, and `CORS_ORIGIN`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build shared tokens and verify tests:
   ```bash
   npm run build
   npm test
   ```
4. Seed initial Admin, sender profiles, templates, company settings, and brand assets:
   ```bash
   npm run seed
   ```
5. Run backend and frontend in separate terminals:
   ```bash
   npm run dev:server
   npm run dev:client
   ```

See [docs/OPERATIONS.md](docs/OPERATIONS.md) for Render free-tier keep-alive setup, RAM upgrade triggers, and MongoDB/asset backup & restore procedures.
