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
- **EduDrop Public Assistant (`Ask EduDrop` storefront widget)**: An anonymous, read-only AI guide mounted on the public `(primary)` pages (closed by default, hidden on login/register/reset/checkout/transaction routes). It answers with live public MongoDB data via server-side tools (`search_products`, `search_schools`, `search_unmet_needs`, `get_school_details`, `search_knowledge`, `recommend_items`), streams friendly tool statuses and replies over SSE, and renders up to 4 server-hydrated cards with internal-only links. The widget includes 4 starter prompts, stop/retry, thumbs feedback, New chat, and `sessionStorage` history with reply-language mirroring; only anonymous run telemetry (sanitized question ≤300 chars, no replies or transcripts) and thumbs ratings are stored. A **Public Assistant** section in Admin AI Ops (`/dashboard/ai-ops`) shows usage, feedback, top tools/questions, and the UTC daily spend cap. Rate limits are 8 questions/min & 60/day per IP, plus a global 250 runs/day and a $0.50/day hard budget cap with conservative reservations and `429`/`Retry-After` / `503` responses.
- **AI Hardening**: Per-user sliding-window rate limits on AI run, feedback, admin read, and intake endpoints; one active Copilot run or intake extraction per account; upload magic-byte validation for JPG/PNG/WebP/PDF documents; role-scoped server-validated tools; and periodic AI maintenance that prunes audit logs older than 180 days and marks stale runs failed.
- **In-App Notifications & Portfolio Demo Guard**: Polling notification bell with unread counts and read/dismiss controls; production `demoGuard` middleware with **1-Click Tabbed Demo Sign-In** (`Donor`, `Bursar`, `Admin`), scheduled database/upload resets, and passkey-protected **Owner Mode** unlock.

---

## Tech Stack

- **Frontend (`frontend/`)**: Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript, Tailwind CSS v4, Radix UI, TanStack React Query & React Table, React Hook Form, ApexCharts, jsPDF.
- **Backend (`backend/`)**: Node.js (`>=20 <25`), Express, TypeScript, MongoDB & Mongoose 8, JWT Authentication (`jsonwebtoken` / `jose`), Multer + Sharp (`.webp` image optimization & EXIF stripping), Nodemailer, Zod validation, Phusion Passenger (`app.js`), Google Gemini REST (`streamGenerateContent` SSE + function calling + structured JSON output) for EduDrop Copilot, the Bursar Intake Agent, and Admin AI Ops, and the official Anthropic SDK (`@anthropic-ai/sdk`) for the optional Claude-backed Public Assistant (with a deterministic offline `mock` provider for local dev/tests).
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
│   │   │                     # notification, order, product, publicChat, school, schoolInbox,
│   │   │                     # schoolInfo, submissions, user)
│   │   ├── config/           # Environment & runtime mode configuration
│   │   ├── helper/           # Seed reset, media cleanup, and owner bypass helpers
│   │   ├── seed.ts           # Database seeding script (npm run seed)
│   │   └── server.ts         # Server entry point (Port 5000, demo reset & storage GC)
│   ├── tests/                # node:test + ts-node backend suites (incl. test:public-chat)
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

#### EduDrop Public Assistant (storefront `Ask EduDrop` widget)

The Public Assistant is **disabled by default** (`PUBLIC_CHAT_ENABLED=false`). To run it locally with the built-in deterministic mock provider:

```env
PUBLIC_CHAT_ENABLED=true
PUBLIC_CHAT_PROVIDER=mock
```

With these values the “Ask EduDrop” launcher appears on public `(primary)` pages and is hidden on `/login`, `/register`, `/admin-login`, `/bursar-login`, `/forget-reset`, `/checkout`, `/transaction`, and `/monthly-transaction`. The widget checks `GET /api/v1/public-chat/status` (which exposes only `{ enabled }`) and stays closed by default. `GET`/`POST /api/v1/public-chat/chat` streams SSE events (`status`, `token`, `recommendations`, `done`, `error`); `POST /api/v1/public-chat/feedback` records thumbs up/down (`{ runId, rating }`). Only public, read-only data is queried by server-side tools; answers and full transcripts are never stored.

When you are ready to use Claude instead of the mock provider, add your own prepaid **Anthropic API key** to `backend/.env` (never commit it, paste it in chat, or expose it to the browser) and switch providers:

```env
PUBLIC_CHAT_ENABLED=true
PUBLIC_CHAT_PROVIDER=claude
ANTHROPIC_API_KEY=sk-ant-...
CLAUDE_MODEL=claude-haiku-5-5
```

Optional tuning: `PUBLIC_CHAT_DAILY_BUDGET_USD` (default `0.50`), `CLAUDE_INPUT_USD_PER_MTOK` (`0.10`), `CLAUDE_OUTPUT_USD_PER_MTOK` (`0.50`), and `PUBLIC_CHAT_ALLOW_MOCK_IN_PRODUCTION` (default `false`; mock is refused in production unless explicitly allowed). The server enforces 8 questions/min and 60/day per IP, a global 250 runs/day, a 1200-character question limit, last 8 history messages, 2 tool rounds (max 4 calls/round), 700 max output tokens, a 45-second timeout, and a UTC daily hard spend cap with conservative budget reservations; exceeded limits return `429` with `Retry-After`, and exhausted budgets or unavailable configuration return `503`. Anthropic usage is estimated from token counts and displayed in Admin AI Ops alongside the daily cap, top tools, top sanitized questions, and feedback score. Keep Anthropic prepaid credit low and monitor the spend cap while testing.

Run the backend Public Assistant automated tests (uses an in-memory MongoDB and does not require local MongoDB or an Anthropic key):

```bash
npm run test:public-chat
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
