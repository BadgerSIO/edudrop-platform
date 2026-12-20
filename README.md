# EduDrop — School Donation Platform

> *"Every Drop Counts for Education"*

**Live Demo:** [https://edudrop-platform.vercel.app/](https://edudrop-platform.vercel.app/)

**EduDrop** is a full-stack school donation and sponsorship platform operated by the **EduDrop Foundation**. It connects alumni, parents, and community donors directly with verified partner schools so they can sponsor pure spring water cases, classroom hydration stations, sanitization products, and essential paper supplies with 100% transparency.

---

## Key Features

- **Public School Directory, Galleries & Leaderboards**: Browse verified partner schools (`/schools`), explore active campus needs and photo galleries (`/schools/[slug]`), and view top community donors on each school's leaderboard.
- **Direct Product Sponsorship & Cart**: Sponsor cases of EduDrop Spring Water, hot & cold classroom dispensers, sanitizers, and paper supplies (`/products`, `/products/[slug]`) with one-time or monthly recurring contributions.
- **Self-Contained Sandbox Checkout & PDF Invoices**: Complete one-time and recurring sponsorships (`/checkout`, `/transaction`, `/monthly-transaction`) seamlessly without external payment gateway credentials, and download formatted PDF invoices (`jsPDF`).
- **Donor Dashboard (`/donar-dashboard`)**: View verified sponsorship impact KPIs, school support allocation charts, upcoming monthly renewals, order tracking (`Pending` → `Processing` → `On the way` → `Received`), profile management, and downloadable PDF invoices.
- **EduDrop Copilot (`/donar-dashboard/copilot`)**: Role-aware donor AI assistant with SSE-streamed answers, a live tool-execution timeline, database-verified recommendation cards (schools, campus needs, catalog products), and persisted thumbs up/down feedback. Tool calls are scoped to the signed-in donor and recommendations are resolved server-side before rendering.
- **Bursar AI Intake Agent (`/bursar-dashboard/intake`)**: School-scoped assistant that extracts supply requests from uploaded images/PDFs or pasted lists using Gemini structured JSON output, matches line items to the active catalog with server-side price validation, and produces an editable draft. Uncertain or unmatched items require confirmation before the bursar approves, which locks a snapshot and generates an `INT-` reference without placing an order or modifying campus needs.
- **Bursar Portal (`/bursar-dashboard`)**: Monitor verified campus funding totals, incoming shipment pipeline stages, and Campus Needs fulfillment progress alongside profile/gallery editing, order confirmation, and the school inbox.
- **Admin Console (`/dashboard`)**: Executive analytics dashboard (KPI strip, `All Active`/`12M`/`6M` Sponsorship Volume Trend, Order Pipeline Donut, ranked `By School`/`By Category` allocation charts, and latest orders) plus full management for partner schools, bursars, catalog products, categories, orders, user accounts, form submissions, **AI Ops (`/dashboard/ai-ops`)**, **Site Content CMS (`/dashboard/site-content`)**, and **Platform Settings (`/dashboard/settings`)**.
- **Admin AI Ops (`/dashboard/ai-ops`)**: Admin-only control room with AI service health, run/success/latency/token KPIs, a 14-day run-volume chart, mode and tool usage mix, recent runs and feedback review, cross-school bursar intake oversight, and a verified audit trail. Includes a read-only **Admin Copilot** with SSE streaming, live tool-call timeline, and server-verified insight cards for schools, campus needs, intake drafts, orders, and AI runs; administrative changes stay in the existing admin screens.
- **AI Hardening**: Per-user sliding-window rate limits on AI run, feedback, admin read, and intake endpoints; one active Copilot run or intake extraction per account; upload magic-byte validation for JPG/PNG/WebP/PDF documents; role-scoped server-validated tools; and periodic AI maintenance that prunes audit logs older than 180 days and marks stale runs failed.
- **In-App Notifications & Portfolio Demo Guard**: Polling notification bell with unread counts and read/dismiss controls; production `demoGuard` middleware with **1-Click Tabbed Demo Sign-In** (`Donor`, `Bursar`, `Admin`), scheduled database/upload resets, and passkey-protected **Owner Mode** unlock.

---

## Tech Stack

- **Frontend (`frontend/`)**: Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript, Tailwind CSS v4, Radix UI, TanStack React Query & React Table, React Hook Form, ApexCharts, jsPDF.
- **Backend (`backend/`)**: Node.js (`>=20 <25`), Express, TypeScript, MongoDB & Mongoose 8, JWT Authentication (`jsonwebtoken` / `jose`), Multer + Sharp (`.webp` image optimization & EXIF stripping), Nodemailer, Zod validation, Phusion Passenger (`app.js`), and Google Gemini REST (`streamGenerateContent` SSE + function calling + structured JSON output) for EduDrop Copilot, the Bursar Intake Agent, and Admin AI Ops.
- **Database Seed (`backend/seed/`)**: **13** pre-populated MongoDB collection snapshots with fictional US partner schools, USD product catalog, CMS content, notifications, and sanitized demo accounts.

---

## Project Structure

```text
├── .agents/skills/           # Workspace agent runbooks (e.g., edudrop-seed-and-verify)
├── GEMINI.md                 # Project-wide context, URLs & README maintenance rules
├── backend/                  # Express + TypeScript + Mongoose REST API
│   ├── app.js                # Phusion Passenger / cPanel Node.js entry point
│   ├── GEMINI.md             # Backend architecture & security invariants
│   ├── scripts/              # Deployment automation (cpanel-auto-deploy.sh)
│   ├── seed/                 # 13 sanitized MongoDB JSON seed collections
│   ├── src/
│   │   ├── app/modules/      # Feature modules (admin, ai, auth, bursar, category, cms, donar,
│   │   │                     # notification, order, product, school, schoolInbox, schoolInfo,
│   │   │                     # submissions, user)
│   │   ├── config/           # Environment & runtime mode configuration
│   │   ├── helper/           # Seed reset, media cleanup, and owner bypass helpers
│   │   ├── seed.ts           # Database seeding script (npm run seed)
│   │   └── server.ts         # Server entry point (Port 5000, demo reset & storage GC)
│   └── uploads/              # Static .webp assets served at /uploads
└── frontend/                 # Next.js 16 App Router application (Port 3000)
    ├── GEMINI.md             # Frontend design tokens & engineering invariants
    ├── proxy.ts              # Role-based route guard for dashboards & auth pages
    ├── app/
    │   ├── (primary)/        # Public pages, schools, products, checkout, login portals, contact
    │   ├── (dashboard)/      # Admin console (/dashboard, /dashboard/site-content, /dashboard/settings)
    │   ├── (bursar-dashboard)/ # School Bursar portal (/bursar-dashboard)
    │   └── (donar-dashboard)/  # Donor portal (/donar-dashboard)
    └── public/               # Branded EduDrop logos, banners, and vector assets
```

---

## Getting Started

### Prerequisites

- **Node.js** `>=20 <25` (v20 or v22 LTS recommended)
- **MongoDB** v6+ running locally (`mongodb://127.0.0.1:27017/edudrop`) or a MongoDB Atlas connection string

### 1. Backend Setup

```bash
cd backend
cp .env.example .env
npm install
```

Configure `backend/.env` as needed (defaults to `PORT=5000` and `DATABASE_URL=mongodb://127.0.0.1:27017/edudrop`). See `backend/.env.example` for optional production settings (`CORS_ORIGINS`, `ALLOW_VERCEL_PREVIEWS`, `DEMO_MODE`, `DEMO_RESET_INTERVAL_MINUTES`, `OWNER_BYPASS_KEY`, `CRON_SECRET`, and `SMTP_*`) and AI Copilot credentials.

To enable **EduDrop Copilot** (`/donar-dashboard/copilot`, `/api/v1/ai/*`), the **Bursar AI Intake Agent** (`/bursar-dashboard/intake`, `/api/v1/ai/bursar/intake/*`), and **Admin AI Ops** (`/dashboard/ai-ops`, `/api/v1/ai/admin/*`), set `GEMINI_API_KEY` in `backend/.env` and optionally override `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`). The key stays server-side only. Without a key, all non-AI routes work normally, Copilot and Admin Copilot run requests return a clear configuration error (`503`), and intake extraction returns `503` while existing drafts and AI Ops historical metrics remain viewable. AI activity and oversight data live in AI-only collections (`AiConversation`, `AiRun`, `AiFeedback`, `AiIntakeDraft`, `AiAuditLog`); uploaded intake documents are processed in memory for extraction only, not saved to disk. Admin Copilot tools are read-only and role-scoped to `admin`. AI endpoints enforce per-user rate limits (returning `429` with `Retry-After`) and allow only one in-flight Copilot run or intake extraction per account; audit logs are pruned after 180 days by the scheduled backend maintenance pass.

To seed the database with the **13** pre-configured collections in `backend/seed/`:

```bash
npm run seed
```

Start the backend development server:

```bash
npm run dev
```

The API will be available at `http://localhost:5000/api/v1` (with health checks at `/health` and `/api/v1/health`).

### 2. Frontend Setup

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

The web application will be available at `http://localhost:3000`. Configure `NEXT_PUBLIC_EDUDROP_SERVER_URL`, `NEXT_PUBLIC_EDUDROP_API_URL`, `NEXT_PUBLIC_EDUDROP_DOMAIN`, and optional `NEXT_PUBLIC_MEDIA_DOMAINS` in `frontend/.env.local` for deployed environments.

---

## Demo Credentials

All seeded demo accounts use the password: **`Password123!`** (and **1-Click Demo Sign-In** tabs are available on `/login` when Demo Mode is enabled).

| Role | Login URL | Email | Associated School / Profile |
| :--- | :--- | :--- | :--- |
| **Admin** | `/admin-login` | `admin@edudrop.org` | EduDrop Foundation Admin |
| **Bursar** | `/bursar-login` | `bursar@oakridge.edu` | Oakridge Technical High School (Austin, TX) |
| **Bursar** | `/bursar-login` | `bursar@stclara.edu` | St. Clara Academy (Denver, CO) |
| **Bursar** | `/bursar-login` | `bursar@westfield.edu` | Westfield Collegiate Institute (Seattle, WA) |
| **Bursar** | `/bursar-login` | `bursar@crestview.edu` | Crestview Preparatory School (Boston, MA) |
| **Donor** | `/login` | `donor@edudrop.org` | Maya Lin (Austin, TX) |
| **Donor** | `/login` | `alex.rivera@example.com` | Alex Rivera (Denver, CO) |
| **Donor** | `/login` | `jordan.taylor@example.com` | Jordan Taylor (Seattle, WA) |
