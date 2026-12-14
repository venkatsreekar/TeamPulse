# TeamPulse — Project Architecture

## 1. System Overview

TeamPulse uses a three-tier architecture:

```text
Browser (Next.js Client Components)
   │  Same-origin fetch + HttpOnly cookie (`teampulse_jwt`)
   ▼
Next.js App Router + BFF Route Handlers (`frontend/src/app/api/**`)
   │  Server-side `Authorization: Bearer <jwt>` + CSRF Origin/Referer/Sec-Fetch-Site checks
   ▼
Strapi 5.64.0 REST API (`backend/src/api/**`)
   │  Custom controllers, role/ownership policies, Strapi 5 users-permissions JWT
   ▼
PostgreSQL 16 (`teampulse`)
```

## 2. Authentication & Security Model

### BFF Session Management (`frontend/src/lib/strapi.ts`, `frontend/src/lib/auth.ts`, `frontend/src/lib/bff.ts`)
- `POST /api/auth/login` authenticates against Strapi `/api/auth/local`, rejects `blocked` or role-less accounts (`403`), and stores the Strapi JWT in an `HttpOnly`, `SameSite=Lax`, `Path=/` cookie named `teampulse_jwt` (`Secure` when `NODE_ENV=production`).
- The JWT is **never** returned in `/api/auth/login` JSON responses and **never** written to `localStorage` or browser-accessible cookies.
- Server components under `frontend/src/app/(protected)/layout.tsx` call `requireServerUser()`, validating the session against Strapi `/api/users/me` on every protected render (`export const dynamic = 'force-dynamic'`).
- `POST /api/auth/logout` clears `teampulse_jwt` with `maxAge: 0`.
- All state-changing BFF routes call `verifyCsrfOrigin(request)`, validating `Sec-Fetch-Site !== 'cross-site'`, matching `Origin` host against expected `Host` / `X-Forwarded-Host`, and falling back to `Referer` host validation.
- Public self-registration (`/api/auth/local/register`) is explicitly disabled (`allow_register = false`) on Strapi startup.

### Backend Authorization & Sanitization (`backend/src/`)
- Application roles (`Admin`, `Team Lead`, `Developer`) are synchronized during `backend/src/index.ts` bootstrap (`ROLE_PERMISSION_ACTIONS`), with Strapi `strictParams: true` and `strictRelations: true` enabled in `backend/config/api.ts`.
- Role & ownership guards live in `backend/src/policies/` (`is-active-user.ts`, `is-admin.ts`, `is-admin-or-lead.ts`, `is-developer.ts`) and custom controllers.
- `backend/src/utils/sanitize.ts` strips sensitive user fields and enforces permission-aware redaction (e.g., setting `sourceBlocker = null` on knowledge articles when a Developer lacks permission to view that blocker).
- Deactivating a user (`PATCH /api/team-members/:id/deactivate`) sets `blocked = true` and revokes refresh/session state, preventing future logins and causing active JWT checks against `/users/me` to reject.

## 3. Role-Based Access Control Matrix

| Capability | Admin | Team Lead | Developer |
| --- | --- | --- | --- |
| Dashboard (`GET /api/dashboard/summary`) | Team-wide metrics | Team-wide metrics | Own assigned tasks, updates, blockers |
| Tasks (`GET /api/tasks`) | All tasks | All tasks | Assigned tasks only |
| Tasks Create / Full Edit (`POST`/`PUT`) | Allowed (active assignees only) | Allowed (active assignees only) | Denied (`403`) |
| Tasks Status Update (`PUT /api/tasks/:documentId`) | Allowed | Allowed | Own assigned tasks (`status` field only) |
| Daily Updates Read (`GET /api/daily-updates`) | Team feed (read-only) | Team feed (read-only) | Own updates only |
| Daily Updates Create / Edit (`POST`/`PUT`) | Denied (`403`) | Denied (`403`) | Own updates only (`409` duplicate date) |
| Blockers Read (`GET /api/blockers`) | All blockers | All blockers | Reported or assigned blockers only |
| Blockers Create (`POST /api/blockers`) | Denied (`403`) | Denied (`403`) | Allowed |
| Blockers Assign / Edit (`PUT /api/blockers/:documentId`) | All fields + active assignee | All fields + active assignee | Assigned only (`status`, `resolutionNotes`) |
| Knowledge Library Read / Search | All articles (with permitted links) | All articles | All articles (`sourceBlocker` redacted if unpermitted) |
| Knowledge Article Create / Convert Blocker | Allowed (resolved blockers) | Allowed (resolved blockers) | Own/assigned resolved blockers only |
| Knowledge Article Edit (`PUT`) | Denied (`403`) | Allowed | Own authored articles only |
| Team Directory Read (`GET /api/team-members`) | Allowed | Allowed | Allowed |
| Team Member Create / Role Change / Deactivate / Reactivate | Allowed (no self-demotion/deactivation) | Denied (`403`) | Denied (`403`) |

## 4. Data Model & PostgreSQL Constraints

Defined across `backend/src/api/*/content-types/*/schema.json` and `backend/src/index.ts`:

- **Users (`up_users`) & Team Profiles (`team_profiles`)**: 1:1 relation enforced by unique database indexes (`team_profiles_user_lnk_user_id_uq`, `team_profiles_user_lnk_profile_id_uq`) and case-insensitive unique email index (`up_users_email_lower_uq`).
- **Tasks (`tasks`)**: `title`, `description`, `status` (`To Do` \| `In Progress` \| `Review` \| `Completed`), `priority` (`Low` \| `Medium` \| `High`), `dueDate`, `assignee`, `createdByUser`. Deletion endpoint is disabled (`404`/`405`).
- **Daily Updates (`daily_updates`)**: `date` normalized to `Asia/Kolkata`, `yesterday`, `today`, `hasBlockers`, `blockerDetails`, `uniqueKey` (`<userId>:<YYYY-MM-DD>`) enforced by unique index `daily_updates_unique_key_uq`.
- **Blockers (`blockers`)**: `title`, `description`, `severity` (`Low` \| `Medium` \| `High`), `status` (`Open` \| `In Progress` \| `Resolved`), `resolutionNotes` (required on `Resolved`), `resolvedAt` (server-set), `reportedBy`, `assignedTo`.
- **Knowledge Articles (`knowledge_articles`)**: `title`, `summary`, `content`, `category` (`Frontend` \| `Backend` \| `Database` \| `DevOps` \| `Other`), `sourceUrl` (safely guarded to `http:`/`https:` links in UI), `author`, `sourceBlocker`, and `sourceBlockerKey` enforced by unique indexes `knowledge_articles_source_blocker_key_uq` and `knowledge_articles_source_blocker_lnk_blocker_uq`.

## 5. Frontend Route & Component Layout

- `frontend/src/app/(protected)/` wraps `/dashboard`, `/tasks`, `/daily-updates`, `/blockers`, `/knowledge`, and `/team` inside `AppShell` (`frontend/src/components/AppShell.tsx`).
- Client views (`DashboardView.tsx`, `TasksView.tsx`, `DailyUpdatesView.tsx`, `BlockersView.tsx`, `KnowledgeView.tsx`, `TeamView.tsx`) communicate solely with same-origin Next.js BFF endpoints under `frontend/src/app/api/**`.
