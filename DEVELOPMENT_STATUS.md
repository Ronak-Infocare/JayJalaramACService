# AeroCool — A.C. Repairing Management System (Development Status)

## Architecture Summary
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts (Single-codebase responsive web platform containing **Admin ERP**, **Customer Portal**, and **Technician Portal**).
- **Backend**: Express + TypeScript (`server.ts`) with REST APIs, Zod request validation, Firebase Admin ID token verification, server-side RBAC permission enforcement, and OpenAPI 3.0 spec at `/api/openapi.json` (ready for Flutter Android/iOS client integration).
- **Database**: Cloud SQL for **PostgreSQL** (`asia-south1`) managed via **Drizzle ORM** (36 normalized relational tables with foreign keys, unique constraints, indexes, and transactional wallet ledger).
  - *Note*: Cloud SQL in AI Studio provides PostgreSQL with Drizzle ORM instead of Prisma/MySQL.

## Completed Modules
- [x] Normalized 36-table PostgreSQL schema (`src/db/schema.ts`) applied via Cloud SQL `UpdateSchema` and verified.
- [x] Idempotent seed data (`src/db/seed.ts`): Exact pricing (`AC Service ₹1,000 / ₹700 / ₹300`, `Gas Filling ₹2,500 / ₹1,800 / ₹700`, `Repair ₹1,500 / ₹1,000 / ₹500`, `AC Installation ₹1,800 / ₹1,250 / ₹550`), 7 roles, 98 granular permissions, AC brands/types, spare parts, service areas, penalty rules, 5 technicians, 5 customers, 10 realistic complaints, payments, settlements, penalties, feedback, and ledger history.
- [x] Firebase Auth Google Sign-In (`src/lib/firebase.ts` & `src/middleware/auth.ts`) with atomic user sync and server-side RBAC permission checks.
- [x] Automatic Technician Assignment Engine (`src/lib/business.ts`) scoring availability, skills, service area, active workload, rating, and acceptance ratio with timeout and rejection retry support.
- [x] Immutable Double-Entry Technician Wallet Ledger (`postWalletTransaction`) with row-level locking (`FOR UPDATE`) and idempotency keys.
- [x] Penalty Management (create, approve with automatic wallet debit, reverse with automatic refund credit).
- [x] Payment Management (cash collection, online payment pending verification, admin verify/reject with automatic one-time commission credit, refunds, Razorpay webhook signature verification endpoint).
- [x] Cash Settlement workflow (technician submission + admin approval reducing cash-in-hand ledger).
- [x] Live PostgreSQL-backed Admin Dashboard with date filters, KPIs, 5 Recharts visualizations, and CSV report exports.
- [x] Customer Portal (service catalog, booking wizard with photo uploads, real-time 8-step tracking, invoice modal, online/cash payment, completion confirmation, 1-5 star feedback).
- [x] Technician Portal (KPI dashboard, accept/reject requests, status progression, diagnosis/work/spare parts entry, before/after photo upload, cash collection, wallet ledger, cash settlement submission).
- [x] Append-only Audit Trail, Notifications Center, Master Data CRUD, Dynamic Role Permission Matrix, and Application Settings.

## Optional External Credentials (`.env`)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — enables live Razorpay checkout & HMAC webhook verification (sandbox server-verified flow works out of the box).
- `FCM_SERVER_KEY`, `SMTP_*`, `SMS_PROVIDER_API_KEY`, `WHATSAPP_PROVIDER_TOKEN` — enables external push/email/SMS/WhatsApp delivery (in-app database notification engine works out of the box).
- **Mobile Clients (Flutter Android/iOS)**: Consume `/api/openapi.json` with Firebase Auth ID tokens (`Authorization: Bearer <idToken>`).
