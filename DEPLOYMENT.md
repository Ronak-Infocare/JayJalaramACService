# AeroCool A.C. Repairing Management System — Deployment & Operations Guide

This guide covers everything needed to deploy, configure, operate, and monitor the centralized **AeroCool ERP** platform (Admin ERP, Customer Portal, Technician Portal, Express API, Cloud SQL PostgreSQL, and Firebase Authentication).

---

## 1. Architecture Overview

| Layer | Technology | Entry Point / Location |
|---|---|---|
| Frontend Web SPA (Admin, Customer, Technician) | React 19, Vite 8, Tailwind CSS v4, Recharts | `src/App.tsx`, built to `dist/` |
| Backend REST API | Express 4 + TypeScript (`tsx`) | `server.ts`, `src/server/routes/*` |
| API Documentation | OpenAPI 3.0.3 + Interactive Explorer | `/api/docs`, `/api/openapi.json` |
| Database | Cloud SQL (PostgreSQL) + Drizzle ORM | `src/db/schema.ts`, `drizzle/0000_initial_schema.sql` |
| Authentication | Firebase Auth (Google Sign-In / ID Token Bearer) | `src/lib/firebase.ts`, `src/middleware/auth.ts` |

---

## 2. Environment Variables

Configure these variables in your runtime environment (never commit secrets to version control):

| Variable | Required | Purpose |
|---|---|---|
| `SQL_HOST` | Yes | Cloud SQL PostgreSQL host or Unix socket path |
| `SQL_USER` | Yes | Database username |
| `SQL_PASSWORD` | Yes | Database password |
| `SQL_DB_NAME` | Yes | Database name |
| `PORT` | Optional | HTTP port (defaults to `3000`) |
| `NODE_ENV` | Yes (prod) | Set to `production` to serve built `dist/` bundle |
| `APP_URL` | Optional | Hosted base URL |
| `RAZORPAY_KEY_ID` | Optional | Razorpay API key ID (for live online payments) |
| `RAZORPAY_KEY_SECRET` | Optional | Razorpay API secret |
| `RAZORPAY_WEBHOOK_SECRET` | Recommended | HMAC-SHA256 webhook signature verification secret |
| `FCM_SERVER_KEY` | Optional | Firebase Cloud Messaging push notification key |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Optional | Email alert relay settings |
| `SMS_PROVIDER_API_KEY` | Optional | SMS notification provider key |
| `WHATSAPP_PROVIDER_TOKEN` | Optional | WhatsApp notification provider token |

See `.env.example` for the clean variable template.

---

## 3. Database Setup & Migrations

1. Ensure the Cloud SQL PostgreSQL instance is provisioned and accessible from the deployment service (in AI Studio this is configured in region `asia-south1`).
2. Apply schema migrations using Drizzle:
   ```bash
   npx drizzle-kit migrate
   ```
   Or run the migration runner:
   ```bash
   npx tsx src/db/migrate.ts
   ```
3. Initial reference data (roles, permissions, service masters, AC brands, AC types, service areas, spare parts, settings) seeds idempotently on first request to `/api/public/catalog` or `/api/me`, or manually via authenticated admin call:
   ```bash
   POST /api/admin/seed
   ```

---

## 4. Build & Run Commands

```bash
# Type check
npm run lint

# Build production frontend bundle
npm run build

# Start production server (serves /api/* and built SPA from dist/)
NODE_ENV=production npm start
```

Health check endpoint:
```text
GET /api/health -> { "status": "ok", "service": "AeroCool AC Repairing ERP API", ... }
```

---

## 5. Authentication & Role Provisioning

- Client apps (Web, Flutter Android/iOS) authenticate users via **Firebase Auth** and send `Authorization: Bearer <Firebase_ID_Token>` on every protected API call.
- On first sign-in:
  - The configured initial owner email (`shingadiyaparth74@gmail.com`) receives `SUPER_ADMIN`.
  - All subsequent self-registered users receive the least-privilege `CUSTOMER` role automatically and get a linked customer record.
- Administrators assign `ADMIN`, `COMPLAINT_MANAGER`, `ACCOUNTS_USER`, `SERVICE_MANAGER`, or `TECHNICIAN` roles from **Admin ERP → Users & Permissions**, where the 14×7 RBAC permission matrix can also be customized.

---

## 6. Payment Gateway & Webhook Configuration

1. Configure `RAZORPAY_WEBHOOK_SECRET` in production secrets.
2. Point the Razorpay webhook URL to:
   ```text
   https://<YOUR_DOMAIN>/api/webhooks/razorpay
   ```
3. Online payments enter `PENDING` status until verified via Admin ERP or a valid HMAC-SHA256-signed webhook.
4. Cash collections can only be recorded by the **assigned technician** or an **administrator**; customers cannot self-confirm cash payments.
5. Technician commissions are credited **once** atomically inside a database transaction using idempotency keys (`COMM-<complaintNumber>`), preventing double credits.

---

## 7. Mobile Client Integration (Flutter / React Native)

1. Point mobile apps at the same base URL (`https://<YOUR_DOMAIN>/api`).
2. Load `/api/openapi.json` into Postman, Swagger, or OpenAPI code generators for strongly typed client models.
3. Call `POST /api/auth/verify-token` right after Firebase sign-in to hydrate user role, `customerId`/`technicianId`, and active permissions.
4. Use `GET /api/complaints/:id/invoice` to retrieve structured JSON invoices for native PDF rendering.

---

## 8. Operational Checklist Before Go-Live

- [ ] Set `NODE_ENV=production` and verify `npm run build && npm run lint` pass.
- [ ] Configure Cloud SQL backups & point-in-time recovery.
- [ ] Add `RAZORPAY_WEBHOOK_SECRET` if accepting live online payments.
- [ ] Verify initial admin sign-in and assign staff/technician roles.
- [ ] Schedule periodic `POST /api/complaints/process-timeouts` (e.g., every 5 minutes via Cloud Scheduler) to reassign unaccepted requests automatically.
- [ ] Export periodic backups from **Admin ERP → Settings → Backup & Security**.
- [ ] Note on dev dependency audit: `bun audit` flags one moderate dev-only advisory in `esbuild <=0.24.2` bundled transitively under `drizzle-kit`; production builds run Vite 8 + Express runtime without exposing the dev server.
