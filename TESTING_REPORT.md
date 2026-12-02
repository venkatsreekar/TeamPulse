# TeamPulse — Day 4 Testing & QA Delivery Report

**Verification Date:** December 2, 2026
**Environment:** Windows, Next.js `16.4.6` (`http://localhost:3000`), Strapi `5.64.0` (`http://localhost:1337`), PostgreSQL `16` (`127.0.0.1:5433`)

---

## 1. Build, TypeScript, and Lint Checks (Run After Final Edits)

| Check | Command | Exit Code | Result |
| --- | --- | --- | --- |
| Backend TypeScript | `cd backend; npx tsc --noEmit` | `0` | Pass (0 errors) |
| Backend Production Build | `cd backend; npm run build` | `0` | Pass (`strapi build` compiled TS and admin panel; zero backend source edits made afterward) |
| Frontend TypeScript | `cd frontend; npx tsc --noEmit` | `0` | Pass (0 errors) |
| Frontend ESLint | `cd frontend; npm run lint` | `0` | Pass (0 errors/warnings) |
| Frontend Production Build | `cd frontend; npm run build` | `0` | Pass (`next build` compiled all 13 routes and 18 API routes cleanly) |

---

## 2. Automated Integration, Security & Regression Suites (Run After Final Edits)

### A. Day 4 Comprehensive Non-Polluting Verification Suite (`scratch/verify-day4.mjs`)
- **Command:** `node "...\scratch\verify-day4.mjs"`
- **Result:** `exit code 0` — **11/11 suites passed, 0 failed, 0 skipped**:
  1. Unauthenticated access redirects (`307` on `/dashboard`, `/tasks`, `/daily-updates`, `/blockers`, `/knowledge`, `/team`), `/login` public `200`, `401/403` on all 7 BFF `GET` collections, public `/api/auth/local/register` blocked (`403`).
  2. CSRF origin enforcement (`Origin: https://evil.example`, `Sec-Fetch-Site: cross-site`, mismatched `Referer`) blocked (`403`) on all 14 mutating BFF routes.
  3. Invalid credentials rejected, deactivated user (`dev2@teampulse.local`) login rejected (`403`), forged JWT rejected (`401`) and cleared (`Max-Age=0`).
  4. Admin, Team Lead, and Developer logins set `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` (`NODE_ENV=production`) cookies with zero JWTs/secrets in JSON; `/api/auth/logout` clears cookie (`Max-Age=0`).
  5. Authenticated SSR HTML renders (`200`) across all 6 protected routes for all 3 roles with zero JWTs, passwords, or internal tokens exposed in HTML, and `/login` redirects (`307`) when already signed in.
  6. Dashboard summary scoping verified (`team` scope with `activeTeamMembers: 3` for Admin/Team Lead; `developer` scope with `activeTeamMembers: undefined` for Developer).
  7. Tasks filtering (`status`, `priority`, `assignee`, `q`), Developer reversible status persistence (`In Progress -> Review -> In Progress`), inactive assignee rejection (`400`), invalid `documentId` (`404`), `DELETE /tasks` disabled (`404/405`), and direct Strapi RBAC (`403`) verified.
  8. Daily Updates filtering (`date`, `user`), Developer isolation & IDOR (`403` on peer update), duplicate `(user, date)` enforcement (`409`), missing `blockerDetails` rejection (`400`), Admin/Team Lead read-only enforcement (`403` on `POST`/`PUT`), and `404` on invalid ID verified.
  9. Blockers filtering (`status`, `severity`, `assignedTo`, `q`), `hasKnowledgeArticle` flag, Developer scoping & peer IDOR (`403`), Admin/Team Lead `POST` rejection (`403`), inactive assignee rejection (`400`), and `404` on invalid ID verified.
  10. Knowledge Library filtering (`category`, `q`), `sourceBlocker` redaction (`null` for unpermitted Developer, populated for Team Lead), non-author edit rejection (`403`), duplicate blocker conversion conflict (`409`), unpermitted blocker conversion (`403`), and `404` on invalid ID verified.
  11. Team Directory `activeOnly=true` filtering (`3` active vs `5` total), role/search filtering, zero leaked password/reset tokens, duplicate email `409`, Admin self-deactivation/self-demotion protection, Admin `PATCH /api/team-members/:id/activate` reactivation & round-trip deactivation, and Team Lead/Developer `403` enforcement verified.

### B. Day 2 Security & Role Audit Regression (`scratch/audit-day2.mjs`)
- **Command:** `node "...\scratch\audit-day2.mjs"`
- **Result:** `exit code 0` — **3/3 audit suites passed** cleanly when run outside Strapi's `/api/auth/local` per-minute rate limit window. (Earlier immediate back-to-back execution hit Strapi's default auth rate limiter due to 11 rapid `/auth/local` logins within 60 seconds; spacing by ~60 seconds resolved it completely.)

### C. Postman / Newman Status (`backend/postman/TeamPulse-Day1.postman_collection.json`)
- **Tool Check:** `newman 6.2.3` is installed.
- **Execution Decision:** Not executed against the live database because inspecting `TeamPulse-Day1.postman_collection.json` confirmed it is a destructive initial-seed script (attempts `POST /team-members` for `lead@teampulse.local`, `dev1@teampulse.local`, `dev2@teampulse.local` expecting `201` on a fresh database, then deactivates `dev2@teampulse.local`). Running it against an already-seeded database fails immediately on `409 Conflict` at duplicate team-member creation.

---

## 3. Day 4 Responsive & UI Verification Scope

- **Environment Limitation (Phase C):** Chrome was running on the host without remote debugging enabled (`DevToolsActivePort` absent) and `playwright` was not installed. Therefore, automated headless/DevTools visual layout inspection across `1440x900`, `1366x768`, `1024x768`, `768x1024`, `390x844`, and `360x800` could not be executed programmatically.
- **Code & SSR Defect Fixes Applied in Day 4 (Phase G):**
  - Added `min-w-0` to the main flex column in `frontend/src/components/AppShell.tsx` (`lg:flex` parent) so wide `overflow-x-auto` data tables remain contained inside `<main>` rather than causing horizontal document overflow around `1024px`.
  - Added `max-h-[90vh] overflow-y-auto` to modal containers in `frontend/src/components/TasksView.tsx`, `frontend/src/components/DailyUpdatesView.tsx`, `frontend/src/components/BlockersView.tsx`, and `frontend/src/components/TeamView.tsx` so tall forms/dialogs remain scrollable on narrow mobile and short `768px` viewports.

---

## 4. Phase E — PostgreSQL Integrity Check & QA Artifact Cleanup Plan

### Integrity Verification (`psql` against `teampulse` on `127.0.0.1:5433`)
- `up_users`: `5` rows (`users_without_profile = 0`, `users_without_role = 0`)
- `team_profiles`: `5` rows (`orphan_profiles = 0`)
- `tasks`: `2` rows
- `daily_updates`: `2` rows
- `blockers`: `2` rows
- `knowledge_articles`: `2` rows

### Records Classification

**Protected Original Demo / Project Records (DO NOT DELETE):**
- `up_users`:
  - `id=1` (`document_id='k0wp9dwxnnzt0tcdm8e0b31u'`, `admin@teampulse.local`, `Admin`, active)
  - `id=2` (`document_id='dtw3b1yd655mqy1ifvlogmh0'`, `lead@teampulse.local`, `Team Lead`, active)
  - `id=3` (`document_id='kgblphg4ldy3cl1ywj89vu6z'`, `dev1@teampulse.local`, `Developer`, active)
  - `id=4` (`document_id='ewi0nxul7swg4n53sw83g8bc'`, `dev2@teampulse.local`, `Developer`, deactivated historical member)
- `team_profiles`: `id=1..4` linked 1:1 to `up_users id=1..4`
- `tasks`: `id=1` (`ugr5mpa5al63z89ajwryf7b5`), `id=2` (`etpih5bbq8ehyhq860x96n5n`)
- `daily_updates`: `id=1` (`odejlpcki0ytff5l72bwarnd`, user `dev1`)
- `blockers`: `id=1` (`bmgaq7tffxexrure0r32eech`, reportedBy/assignedTo `dev1`)
- `knowledge_articles`: `id=1` (`pq3gy1rfkv2h18bxegdr2nme`, sourceBlocker `bmgaq7tffxexrure0r32eech`, author `dev1`)

**Identified Day 3 QA Artifacts (Pending Explicit User Approval Before Deletion):**
None of the Day 4 checks created new rows. The following 5 isolated QA records originate strictly from Day 3 verification and have zero dependencies from demo records:
1. `knowledge_articles id=2` (`document_id='tuslfsnfyz4lvjlqzmv3y8n2'`, title `'Day 3 Blocker Fix 1796116970071 #0'`, author user `id=5`, sourceBlocker `huvznv6up1qgosndyvou3hr2`)
2. `blockers id=2` (`document_id='huvznv6up1qgosndyvou3hr2'`, title `'Day 3 Test Blocker 1796116970071'`, reportedBy/assignedTo user `id=5`)
3. `daily_updates id=2` (`document_id='novzbgmbr426x1qg8bivlfkg'`, date `'2026-12-02'`, `unique_key='5:2026-12-02'`, user `id=5`)
4. `team_profiles id=5` (`document_id='remp8a8auknyglbkhxuj9dvn'`, displayName `'QA Engineer Temp'`, linked to user `id=5`)
5. `up_users id=5` (`document_id='dh2q9yxfspmg1xmo1s1drab1'`, email `'day3.qa.1796116970071@teampulse.local'`, deactivated)

**Status:** Preserved intact pending explicit user confirmation of the deletion order above.
