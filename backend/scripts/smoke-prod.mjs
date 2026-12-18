import assert from 'node:assert/strict';

const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const BACKEND_URL = (process.env.BACKEND_URL || 'http://127.0.0.1:1337').replace(/\/+$/, '');

async function req(url, { method = 'GET', body, cookie, origin } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  if (origin) {
    headers.Origin = origin;
    headers.Referer = `${origin}/`;
  }
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, headers: res.headers };
}

async function run() {
  // 1. Strapi health check
  const health = await fetch(`${BACKEND_URL}/_health`);
  assert.ok(health.status === 204 || health.status === 200, `Backend health failed: ${health.status}`);
  console.log(`PASS backend /_health -> ${health.status}`);

  // 2. Frontend login route reachable
  const loginPage = await fetch(`${FRONTEND_URL}/manager/login`);
  assert.equal(loginPage.status, 200, `Frontend /manager/login failed: ${loginPage.status}`);
  console.log(`PASS frontend /manager/login -> ${loginPage.status}`);

  // 3. Unauthenticated BFF protected check
  const unauthMe = await req(`${FRONTEND_URL}/api/auth/me`);
  assert.ok(unauthMe.status === 401 || unauthMe.status === 403, `Expected 401/403 unauth, got ${unauthMe.status}`);
  console.log(`PASS unauthenticated /api/auth/me -> ${unauthMe.status}`);

  // 4. Cross-origin CSRF check on BFF
  const csrfRes = await req(`${FRONTEND_URL}/api/teams`, {
    method: 'POST',
    origin: 'https://evil.example',
    body: { name: 'Blocked' },
  });
  assert.equal(csrfRes.status, 403, `Expected 403 CSRF, got ${csrfRes.status}`);
  console.log(`PASS CSRF rejection -> ${csrfRes.status}`);

  console.log('Production smoke checks passed.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
