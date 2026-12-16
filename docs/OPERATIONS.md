# Operations, Hosting & Backup Runbook

## 1. Deployment Architecture & Rejected Alternatives

- **Frontend (Vercel / Netlify):** Static React/Vite bundle communicating cross-origin with Render via `Authorization: Bearer <token>` and strict `CORS_ORIGIN`.
- **Backend + Puppeteer (Render Docker):** Long-running container ([Dockerfile](../Dockerfile)) bundling Node 22, Chromium, `fontconfig`, and local fonts (`Carlito`, `Liberation Sans`, `Noto Sans Arabic`), verified with `fc-list` during build. Docker Engine / Docker Desktop (free for small businesses) guarantees identical line-breaking and page counts between local verification and production.
- **Rejected Alternatives:**
  - *Puppeteer inside Vercel/Netlify serverless functions:* Rejected due to Chromium binary size limits, read-only filesystem/font limitations, memory constraints, and cold-start timeouts.
  - *Hosted PDF APIs:* Rejected due to restrictive free tiers and reduced control over custom fonts and pixel-exact A4 layout.
  - *Programmatic PDF libraries (`pdfkit`, `react-pdf`):* Rejected because layout drifts from HTML live preview and DOM height cannot be measured for Smart Fit.

---

## 2. Free-Tier Launch Option & Upgrade Triggers

### Keep-Alive Configuration
- Point an external uptime pinger (**UptimeRobot**, **cron-job.org**, or **Better Stack**) at:
  ```text
  GET https://<your-render-service>.onrender.com/api/health
  ```
- Interval: **every 5–10 minutes** to prevent Render free-tier spin-down.
- **IMPORTANT:** Never ping `/api/ready` for keep-alive. `/api/ready` checks MongoDB Atlas connectivity and font readiness; keep-alive traffic belongs strictly on `/api/health`, which performs zero DB or Chromium work.

### Render Free-Tier Limits & When to Upgrade
- **Free-tier constraints:** `~512 MB` RAM (Chromium can OOM/crash under concurrent PDF renders), periodic restarts, monthly free instance-hour caps, and ephemeral local disk (mitigated by GridFS/R2 storage).
- **Recommended usage:** Development, demos, and a small pilot (`PDF_RENDER_CONCURRENCY=1`).
- **Mandatory Upgrade Triggers (move to a paid always-on Render instance, ideally `2 GB+` RAM for reliable Chromium concurrency):**
  1. Any Chromium OOM crash or memory restart during PDF generation.
  2. Moving from pilot into daily staff production usage.
  3. Requiring zero cold-start sleep without external pinging.

*(Verify current Render Starter/Standard monthly pricing on Render's pricing page prior to production cutover.)*

---

## 3. Backup & Restore Runbook

### What Must Be Backed Up
1. **MongoDB Atlas Database (`phoenix_quotation`):** Contains all collections (`users`, `clients`, `properties`, `quotations`, `quotationTemplates`, `senderProfiles`, `companySettings`, `documentAssets`, `referenceCounters`, `auditLogs`) **and** GridFS binary buckets (`phoenix_files.files`, `phoenix_files.chunks`) when `STORAGE_PROVIDER=gridfs`.
2. **Private Object Storage (if `STORAGE_PROVIDER=r2` or `s3`):** Enable bucket versioning and cross-region/scheduled replication.

### Automated Backup Schedule
- Enable MongoDB Atlas automated snapshots (or scheduled `mongodump --uri="$MONGODB_URI" --archive=backup-$(date +%F).gz --gzip` encrypted at rest with GPG/KMS to off-site private storage daily, retaining at least 30 days).

### Restore Verification Procedure
1. Restore database archive to a staging cluster:
   ```bash
   mongorestore --uri="$STAGING_MONGODB_URI" --archive=backup-YYYY-MM-DD.gz --gzip --drop
   ```
2. Verify `/api/ready` returns `200 OK` (`database: "up"`, `bundledFonts: "present"`).
3. Verify a stored quotation PDF download (`GET /api/quotations/:id/pdf`) passes SHA-256 checksum verification (`PDF_CHECKSUM_MISMATCH` not triggered) and opens cleanly as A4.
