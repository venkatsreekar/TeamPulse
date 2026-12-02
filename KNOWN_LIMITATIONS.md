# TeamPulse — Known Limitations

1. **Blocker `reportedBy` Filter Not Implemented in Backend Contract**
   - `GET /api/blockers` (`backend/src/api/blocker/controllers/blocker.ts`) supports filtering by `status`, `severity`, `assignedTo`, `q`, `page`, and `pageSize`. A `reportedBy` query filter parameter is intentionally absent to preserve the approved Day 1 API contract.

2. **Stateless JWT Logout Behavior on Next.js BFF**
   - `POST /api/auth/logout` clears the browser `teampulse_jwt` cookie (`Max-Age=0`), ending the browser session immediately. Because standard Strapi JWTs are stateless until expiration (`jwtManagement: 'refresh'` revokes refresh tokens on deactivation/logout workflows when refresh tokens are rotated, while existing short-lived access JWTs remain cryptographically valid until `exp` unless the account is deactivated/`blocked=true`, which is enforced immediately via `/users/me` on every protected SSR load and active-user check).

3. **Strapi `/api/auth/local` Built-In Rate Limiting**
   - Strapi enforces a per-IP request rate limit (~10 requests/minute from `127.0.0.1`) on `POST /api/auth/local` (`429 RateLimitError`). Automated test suites executing many rapid logins in succession should reuse per-role tokens rather than re-authenticating every request.

4. **Day 1 Postman Collection Assumes an Empty Initial Database**
   - `backend/postman/TeamPulse-Day1.postman_collection.json` creates `lead@teampulse.local`, `dev1@teampulse.local`, and `dev2@teampulse.local` from scratch (`201`). Running it against a pre-seeded PostgreSQL database fails on `409 Conflict`.

5. **Interactive Browser Visual Testing Across Viewports (Day 4 Environment Constraint)**
   - During Day 4 QA, Chrome remote debugging (`DevToolsActivePort`) was unavailable and `playwright` was not installed in the workspace. End-to-end HTTP/SSR rendering, BFF cookie behavior, API/RBAC contracts, and responsive CSS classes (`AppShell.tsx` `min-w-0` and modal `max-h-[90vh] overflow-y-auto`) were verified via source inspection, production builds, and live HTTP test suites; interactive pixel/screenshot verification across all target viewports (`1440x900` down to `360x800`) remains pending a browser-attached environment.

6. **Day 3 QA Database Records Retained Pending Approval**
   - Five isolated Day 3 QA test rows (temporary user `id=5` `day3.qa.1796116970071@teampulse.local` plus its associated `team_profiles`, `daily_updates`, `blockers`, and `knowledge_articles` rows listed in [TESTING_REPORT.md](TESTING_REPORT.md)) remain in PostgreSQL awaiting explicit user approval for cleanup.
