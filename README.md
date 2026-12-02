# TeamPulse

TeamPulse is an internal engineering workspace for managing team tasks, daily standup updates, technical blockers, a searchable engineering knowledge library, and role-based team membership.

## Technology Stack

- **Frontend:** Next.js `16.4.6` (App Router, Turbopack), React `19.3.0`, TypeScript, Tailwind CSS `4.3.3`
- **Backend:** Strapi `5.64.0` (TypeScript, REST API)
- **Database:** PostgreSQL `16` (`pg` `8.20.0`)
- **Authentication & Architecture:** Next.js Backend-for-Frontend (BFF) forwarding `HttpOnly` JWT session cookies (`teampulse_jwt`) to Strapi 5

## Project Structure

- [backend/](backend/) — Strapi 5 REST backend, content-type schemas, role policies, DB bootstrap indexes, and PostgreSQL integration
- [frontend/](frontend/) — Next.js 16 App Router application, BFF API route handlers under `src/app/api/`, and UI views
- [PROJECT_ARCHITECTURE.md](PROJECT_ARCHITECTURE.md) — System design, security model, data model, and API contracts
- [TESTING_REPORT.md](TESTING_REPORT.md) — Day 4 QA verification results and Phase E database artifact review
- [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) — Documented scope constraints and environment limitations

## Prerequisites

- Node.js `>=22.0.0 <=26.x.x`
- npm `>=6.0.0`
- PostgreSQL `16` with a dedicated database (e.g., `teampulse`)

## Environment Setup

Never commit `.env` or `.env.local` files. Copy the templates and configure local secrets:

1. **Backend (`backend/.env` from `backend/.env.example`)**
   - `HOST`, `PORT` (default `1337`)
   - Strapi secrets: `APP_KEYS`, `API_TOKEN_SALT`, `ADMIN_JWT_SECRET`, `JWT_SECRET`, `TRANSFER_TOKEN_SALT`, `ENCRYPTION_KEY`
   - PostgreSQL settings: `DATABASE_CLIENT=postgres`, `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USERNAME`, `DATABASE_PASSWORD`, `DATABASE_SSL`
   - Initial Admin bootstrap (used on first startup when zero Admin users exist): `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME`

2. **Frontend (`frontend/.env.local` from `frontend/.env.example`)**
   - `STRAPI_API_URL=http://localhost:1337/api` (server-side only; never prefixed with `NEXT_PUBLIC_`)

## Installation & Build

```bash
# Backend
cd backend
npm install
npx tsc --noEmit
npm run build

# Frontend
cd ../frontend
npm install
npx tsc --noEmit
npm run lint
npm run build
```

## Running Locally

Start PostgreSQL first, then run both services in separate terminals:

```bash
# Terminal 1 — Strapi Backend (http://localhost:1337)
cd backend
npm run develop   # or npm run start after building

# Terminal 2 — Next.js Frontend (http://localhost:3000)
cd frontend
npm run start     # or npm run dev
```

## Application Modules & Routes

- `/login` — Public sign-in screen (public self-signup is disabled)
- `/dashboard` — Role-scoped metrics (`team` scope for Admin/Team Lead; `developer` scope for Developer) and recent activity
- `/tasks` — Task directory, filters (`status`, `priority`, `assignee`, `q`), creation/editing (Admin/Team Lead), and assigned status updates (Developer)
- `/daily-updates` — Standup updates normalized to `Asia/Kolkata`, one-per-user-per-day enforcement, and read-only team feed for Admin/Team Lead
- `/blockers` — Developer blocker reporting, Admin/Team Lead triage and assignment, resolution notes enforcement, and one-click Knowledge Article conversion
- `/knowledge` — Searchable engineering knowledge articles with category filtering and redaction of unpermitted `sourceBlocker` links
- `/team` — Team directory with Active/Inactive badges, role management, member provisioning, and deactivation (Admin only)
