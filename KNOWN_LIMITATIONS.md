# TeamPulse — Known Limitations

1. **Blocker `reportedBy` Filter Not Implemented in Backend Contract**
   - `GET /api/blockers` (`backend/src/api/blocker/controllers/blocker.ts`) supports filtering by `status`, `severity`, `assignedTo`, `q`, `page`, and `pageSize`. A `reportedBy` query filter parameter is intentionally absent to preserve the approved Day 1 API contract.

2. **Stateless JWT Logout Behavior on Next.js BFF**
   - `POST /api/auth/logout` clears the browser `teampulse_jwt` cookie (`Max-Age=0`), ending the browser session immediately. Because standard Strapi JWTs are stateless until expiration (`jwtManagement: 'refresh'` revokes refresh tokens on deactivation/logout workflows when refresh tokens are rotated, while existing short-lived access JWTs remain cryptographically valid until `exp` unless the account is deactivated/`blocked=true`, which is enforced immediately via `/users/me` on every protected SSR load and active-user check).

3. **Strapi `/api/auth/local` Built-In Rate Limiting**
   - Strapi enforces a per-IP request rate limit (~10 requests/minute from `127.0.0.1`) on `POST /api/auth/local` (`429 RateLimitError`). Automated test suites executing many rapid logins in succession should reuse per-role tokens rather than re-authenticating every request.

4. **Day 1 Postman Collection Assumes an Empty Initial Database**
   - `backend/postman/TeamPulse-Day1.postman_collection.json` creates `lead@teampulse.local`, `dev1@teampulse.local`, and `dev2@teampulse.local` from scratch (`201`). Running it against a pre-seeded PostgreSQL database fails on `409 Conflict`.

5. **Headless Chromium Browser Verification Mode**
   - Automated UI, console, network, and 42 route×viewport overflow checks (`1440x900`, `1366x768`, `1024x768`, `768x1024`, `390x844`, `360x800`) were verified via Chrome DevTools Protocol using an isolated headless Chromium `--user-data-dir` profile rather than the host user's live Chrome session.
