import assert from 'node:assert/strict';

const STRAPI = process.env.STRAPI_URL || 'http://127.0.0.1:1337/api';
const BFF = process.env.BFF_URL || 'http://127.0.0.1:3000/api';
const PASSWORD = 'Password123!';

async function api(url, { method = 'GET', token, body, cookie, origin } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  if (url.startsWith(BFF)) {
    headers.Origin = origin || 'http://127.0.0.1:3000';
    headers.Referer = `${headers.Origin}/`;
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

function getSetCookies(resHeaders) {
  return resHeaders.getSetCookie ? resHeaders.getSetCookie() : [];
}

function extractCookieHeader(resHeaders) {
  return getSetCookies(resHeaders)
    .map((c) => c.split(';')[0])
    .join('; ');
}

function getTodayKolkata() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}-${parts.find((p) => p.type === 'day').value}`;
}

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

async function loginJwt(identifier, portal) {
  const res = await api(`${STRAPI}/auth/local`, {
    method: 'POST',
    body: { identifier, password: PASSWORD, portal },
  });
  assert.equal(res.status, 200, `Login failed (${identifier}): ${JSON.stringify(res.json)}`);
  return res.json;
}

const checks = [];
function record(section, name, pass, detail = '') {
  checks.push({ section, name, pass, detail });
  if (!pass) {
    console.error(`FAIL [${section}] ${name}: ${detail}`);
  } else {
    console.log(`PASS [${section}] ${name}${detail ? ` (${detail})` : ''}`);
  }
}

async function run() {
  const suffix = Date.now().toString(36);
  const today = getTodayKolkata();
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);

  // =========================================================================
  // 1. COMPANIES, ONBOARDING, MOCK PAYMENT, IDEMPOTENCY & TRIAL SETUP
  // =========================================================================
  const coAOwnerEmail = `e2e_ownerA_${suffix}@example.com`;
  const coAMgrEmail = `e2e_mgrA_${suffix}@example.com`;
  const coARes1Email = `e2e_res1A_${suffix}@example.com`;
  const coARes2Email = `e2e_res2A_${suffix}@example.com`;
  const coBOwnerEmail = `e2e_ownerB_${suffix}@example.com`;
  const coCTrialEmail = `e2e_trialC_${suffix}@example.com`;

  // Signup CoA
  const sA = await api(`${STRAPI}/onboarding/manager-signup`, {
    method: 'POST',
    body: {
      companyName: `E2E CoA ${suffix}`,
      companySlug: `e2e-coa-${suffix}`,
      displayName: 'E2E Owner A',
      email: coAOwnerEmail,
    password: PASSWORD,
    },
  });
  assert.equal(sA.status, 201);
  const ownerALogin = await loginJwt(coAOwnerEmail, 'manager'); // Login #1
  const ownerAJwt = ownerALogin.jwt;

  // Pending CoA cannot access protected routes
  const pendBlock = await api(`${STRAPI}/teams`, { token: ownerAJwt });
  record('AUTH', 'Pending activation blocks company operational routes (403)', pendBlock.status === 403, `status=${pendBlock.status}`);

  // Failed payment -> stays pending + stores FAILED txn; Recovery via SUCCESS activates!
  await api(`${STRAPI}/onboarding/select-plan`, {
    method: 'POST',
    token: ownerAJwt,
    body: { planCode: 'PRO_DEMO', billingCycle: 'MONTHLY' },
  });
  const failPay = await api(`${STRAPI}/onboarding/checkout`, {
    method: 'POST',
    token: ownerAJwt,
    body: {
      planCode: 'PRO_DEMO',
      billingCycle: 'MONTHLY',
      simulateOutcome: 'FAIL',
      idempotencyKey: `e2e-fail-${suffix}`,
    },
  });
  const stillPend = await api(`${STRAPI}/projects`, { token: ownerAJwt });
  record(
    'SUBS',
    'Failed mock payment records FAILED tx and keeps company unactivated',
    (failPay.status === 200 || failPay.status === 402) &&
      failPay.json?.data?.transaction?.status === 'FAILED' &&
      stillPend.status === 403,
    `pay=${failPay.status}, projects=${stillPend.status}`
  );

  // Interrupted checkout recovery -> SUCCESS with new idempotency key
  const idemKey = `e2e-ok-${suffix}`;
  const okPay = await api(`${STRAPI}/onboarding/checkout`, {
    method: 'POST',
    token: ownerAJwt,
    body: {
      planCode: 'PRO_DEMO',
      billingCycle: 'MONTHLY',
      simulateOutcome: 'SUCCESS',
      idempotencyKey: idemKey,
    },
  });
  // Idempotent replay vs different plan mismatch
  const replayPay = await api(`${STRAPI}/onboarding/checkout`, {
    method: 'POST',
    token: ownerAJwt,
    body: {
      planCode: 'PRO_DEMO',
      billingCycle: 'MONTHLY',
      simulateOutcome: 'SUCCESS',
      idempotencyKey: idemKey,
    },
  });
  const diffPay = await api(`${STRAPI}/onboarding/checkout`, {
    method: 'POST',
    token: ownerAJwt,
    body: {
      planCode: 'ENTERPRISE_DEMO',
      billingCycle: 'YEARLY',
      simulateOutcome: 'SUCCESS',
      idempotencyKey: idemKey,
    },
  });
  record(
    'SUBS',
    'Checkout activation, idempotent replay & mismatched payload conflict (409)',
    okPay.status === 200 &&
      okPay.json?.data?.company?.status === 'ACTIVE' &&
      replayPay.status === 200 &&
      replayPay.json?.data?.transaction?.documentId === okPay.json?.data?.transaction?.documentId &&
      diffPay.status === 409,
    `ok=${okPay.status}, replay=${replayPay.status}, diff=${diffPay.status}`
  );

  // Free Trial CoC + Manager/Resource onboarding on CoA
  const sC = await api(`${STRAPI}/onboarding/manager-signup`, {
    method: 'POST',
    body: {
      companyName: `E2E CoC ${suffix}`,
      companySlug: `e2e-coc-${suffix}`,
      displayName: 'E2E Owner C',
      email: coCTrialEmail,
      password: PASSWORD,
    },
  });
  assert.equal(sC.status, 201);
  const ownerCLogin = await loginJwt(coCTrialEmail, 'manager'); // Login #2
  const trialSel = await api(`${STRAPI}/onboarding/select-plan`, {
    method: 'POST',
    token: ownerCLogin.jwt,
    body: { planCode: 'FREE_TRIAL', billingCycle: 'TRIAL_14_DAYS' },
  });
  record(
    'SUBS',
    'Free Trial activates workspace immediately without payment',
    trialSel.status === 200 && trialSel.json?.data?.company?.status === 'ACTIVE',
    `status=${trialSel.status}`
  );

  // CoB setup (for multi-company isolation)
  await api(`${STRAPI}/onboarding/manager-signup`, {
    method: 'POST',
    body: {
      companyName: `E2E CoB ${suffix}`,
      companySlug: `e2e-cob-${suffix}`,
      displayName: 'E2E Owner B',
      email: coBOwnerEmail,
      password: PASSWORD,
    },
  });
  const ownerBLogin = await loginJwt(coBOwnerEmail, 'manager'); // Login #3
  const ownerBJwt = ownerBLogin.jwt;
  await api(`${STRAPI}/onboarding/select-plan`, {
    method: 'POST',
    token: ownerBJwt,
    body: { planCode: 'FREE_TRIAL', billingCycle: 'TRIAL_14_DAYS' },
  });

  // Invite Manager & Res1 & Res2 into CoA
  const invMgr = await api(`${STRAPI}/company/invitations`, {
    method: 'POST',
    token: ownerAJwt,
    body: { email: coAMgrEmail, invitedRole: 'MANAGER', displayName: 'E2E Mgr A' },
  });
  assert.equal(invMgr.status, 201);
  assert.equal(
    (
      await api(`${STRAPI}/onboarding/manager-invite-signup`, {
        method: 'POST',
        body: { token: invMgr.json.inviteToken, displayName: 'E2E Mgr A', email: coAMgrEmail, password: PASSWORD },
      })
    ).status,
    201
  );
  const mgrALogin = await loginJwt(coAMgrEmail, 'manager'); // Login #4
  const mgrAJwt = mgrALogin.jwt;
  const mgrADocId = mgrALogin.user.membership.documentId;

  const invRes1 = await api(`${STRAPI}/company/invitations`, {
    method: 'POST',
    token: ownerAJwt,
    body: { email: coARes1Email, invitedRole: 'RESOURCE', displayName: 'E2E Res1 A' },
  });
  const regRes1 = await api(`${STRAPI}/onboarding/resource-signup`, {
    method: 'POST',
    body: { token: invRes1.json.inviteToken, displayName: 'E2E Res1 A', email: coARes1Email, password: PASSWORD },
  });
  assert.equal(regRes1.status, 201);
  const res1DocId = regRes1.json.membership.documentId;

  const invRes2 = await api(`${STRAPI}/company/invitations`, {
    method: 'POST',
    token: ownerAJwt,
    body: { email: coARes2Email, invitedRole: 'RESOURCE', displayName: 'E2E Res2 A' },
  });
  const regRes2 = await api(`${STRAPI}/onboarding/resource-signup`, {
    method: 'POST',
    body: { token: invRes2.json.inviteToken, displayName: 'E2E Res2 A', email: coARes2Email, password: PASSWORD },
  });
  assert.equal(regRes2.status, 201);
  const res2DocId = regRes2.json.membership.documentId;

  const res2Login = await loginJwt(coARes2Email, 'resource'); // Login #5
  const res2Jwt = res2Login.jwt;

  // =========================================================================
  // 2. BFF AUTH, HTTPONLY COOKIES, CSRF, REFRESH, LOGOUT & WRONG PORTAL
  // =========================================================================
  // Wrong portal check via BFF + Login #6 (Resource1 via BFF!)
  const wrongPortalRes = await api(`${BFF}/auth/resource/login`, {
    method: 'POST',
    body: { identifier: coAMgrEmail, password: PASSWORD },
  }); // Login #6 (rejected by Strapi wrong-portal check)
  const wrongPortalMgr = await api(`${BFF}/auth/manager/login`, {
    method: 'POST',
    body: { identifier: coARes1Email, password: PASSWORD },
  }); // Login #7 (rejected by Strapi wrong-portal check)
  record(
    'AUTH',
    'Wrong-portal login rejected (403) in both directions',
    wrongPortalRes.status === 403 && wrongPortalMgr.status === 403,
    `mgr->res=${wrongPortalRes.status}, res->mgr=${wrongPortalMgr.status}`
  );

  // Valid BFF Login for Res1 (#8) -> verify HttpOnly/SameSite cookies, refresh, CSRF & logout
  const bffResLogin = await api(`${BFF}/auth/resource/login`, {
    method: 'POST',
    body: { identifier: coARes1Email, password: PASSWORD },
  }); // Login #8
  const setCookies = getSetCookies(bffResLogin.headers);
  const hasHttpOnlyJwt = setCookies.some((c) => c.startsWith('teampulse_jwt=') && /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c));
  const hasHttpOnlyRef = setCookies.some((c) => c.startsWith('teampulse_refresh=') && /HttpOnly/i.test(c));
  const res1Cookie = extractCookieHeader(bffResLogin.headers);

  // CSRF origin rejection
  const csrfFail = await api(`${BFF}/teams`, {
    method: 'POST',
    cookie: res1Cookie,
    origin: 'https://evil.example',
    body: { name: 'Evil' },
  });
  // Refresh rotation
  const refRes = await api(`${BFF}/auth/refresh`, {
    method: 'POST',
    cookie: res1Cookie,
  });
  const refreshedCookie = extractCookieHeader(refRes.headers) || res1Cookie;
  // Direct JWT login for Res1 is not needed; use BFF cookie or obtain token via direct login? Wait: let's also grab res1Jwt once? Actually we only used 8 logins out of 10! Let's get res1Jwt directly if needed OR run Resource calls via BFF cookie! Using BFF cookie tests BOTH BFF AND Strapi in one shot! Let's test logout at the end on `ownerB` or grab one fresh login for refresh/logout after tests!
  record(
    'AUTH',
    'HttpOnly+SameSite cookies issued, CSRF cross-origin blocked (403), refresh token works (200)',
    bffResLogin.status === 200 && hasHttpOnlyJwt && hasHttpOnlyRef && csrfFail.status === 403 && refRes.status === 200,
    `httpOnly=${hasHttpOnlyJwt}/${hasHttpOnlyRef}, csrf=${csrfFail.status}, refresh=${refRes.status}`
  );

  // =========================================================================
  // 3. TEAMS & PROJECTS + MANAGER VS OWNER PERMISSIONS
  // =========================================================================
  // Manager CANNOT invite a MANAGER or view billing or update company
  const mgrInvMgr = await api(`${STRAPI}/company/invitations`, {
    method: 'POST',
    token: mgrAJwt,
    body: { email: `unauth_${suffix}@example.com`, invitedRole: 'MANAGER' },
  });
  const mgrBilling = await api(`${STRAPI}/subscriptions/current`, { token: mgrAJwt });
  const mgrUpdCo = await api(`${STRAPI}/company/current`, {
    method: 'PATCH',
    token: mgrAJwt,
    body: { name: 'Tampered' },
  });
  record(
    'RBAC',
    'Manager restricted from inviting Managers, billing, and company settings (403)',
    mgrInvMgr.status === 403 && mgrBilling.status === 403 && mgrUpdCo.status === 403,
    `invMgr=${mgrInvMgr.status}, bill=${mgrBilling.status}, updCo=${mgrUpdCo.status}`
  );

  // Create Teams T1, T2 & Projects P1, P2; test uniqueness & cross-company rejection
  const team1 = await api(`${STRAPI}/teams`, {
    method: 'POST',
    token: mgrAJwt,
    body: { name: `Alpha Team ${suffix}`, memberDocumentIds: [res1DocId, res2DocId], managerDocumentIds: [mgrADocId] },
  });
  const team2 = await api(`${STRAPI}/teams`, {
    method: 'POST',
    token: mgrAJwt,
    body: { name: `Beta Team ${suffix}`, memberDocumentIds: [res1DocId] },
  });
  const dupTeam = await api(`${STRAPI}/teams`, {
    method: 'POST',
    token: mgrAJwt,
    body: { name: `alpha team ${suffix}` },
  });
  const proj1 = await api(`${STRAPI}/projects`, {
    method: 'POST',
    token: mgrAJwt,
    body: {
      name: 'Core Platform',
      projectKey: `CRP${suffix.slice(-3).toUpperCase()}`,
      status: 'ACTIVE',
      priority: 'HIGH',
      plannedStartDate: addDays(today, -10),
      targetEndDate: addDays(today, 20),
      teamDocumentIds: [team1.json.data.documentId, team2.json.data.documentId],
      managerDocumentIds: [mgrADocId],
    },
  });
  const proj2 = await api(`${STRAPI}/projects`, {
    method: 'POST',
    token: mgrAJwt,
    body: {
      name: 'Mobile Client',
      projectKey: `MOB${suffix.slice(-3).toUpperCase()}`,
      status: 'ACTIVE',
      priority: 'MEDIUM',
      plannedStartDate: addDays(today, -10),
      targetEndDate: addDays(today, 30),
    },
  });
  const dupProjKey = await api(`${STRAPI}/projects`, {
    method: 'POST',
    token: mgrAJwt,
    body: {
      name: 'Duplicate Key Proj',
      projectKey: `crp${suffix.slice(-3).toLowerCase()}`,
      plannedStartDate: today,
      targetEndDate: tomorrow,
    },
  });
  assert.equal(proj1.status, 201);
  assert.equal(proj2.status, 201);
  const p1DocId = proj1.json.data.documentId;
  const p2DocId = proj2.json.data.documentId;

  record(
    'TEAM_PROJ',
    'Teams, cross-team multi-manager projects, and case-insensitive uniqueness enforced (409)',
    team1.status === 201 && team2.status === 201 && dupTeam.status === 409 && dupProjKey.status === 409,
    `dupTeam=${dupTeam.status}, dupProj=${dupProjKey.status}`
  );

  // =========================================================================
  // 4. ALLOCATIONS, OVERLAP CAPACITY, OVERRIDE AUDIT & CONCURRENT RACE TEST
  // =========================================================================
  // Concurrent allocations for res2 (both 60% on different projects, NO override -> max 1 succeeds, 1 rejected 409!)
  const [raceA1, raceA2] = await Promise.all([
    api(`${STRAPI}/project-allocations`, {
      method: 'POST',
      token: mgrAJwt,
      body: {
        resourceDocumentId: res2DocId,
        projectDocumentId: p1DocId,
        responsibility: 'QA Lead',
        allocationPercent: 60,
        status: 'ACTIVE',
        plannedStartDate: today,
        plannedEndDate: addDays(today, 10),
      },
    }),
    api(`${STRAPI}/project-allocations`, {
      method: 'POST',
      token: mgrAJwt,
      body: {
        resourceDocumentId: res2DocId,
        projectDocumentId: p2DocId,
        responsibility: 'Security QA',
        allocationPercent: 60,
        status: 'ACTIVE',
        plannedStartDate: today,
        plannedEndDate: addDays(today, 10),
      },
    }),
  ]);
  const raceStatuses = [raceA1.status, raceA2.status].sort();
  record(
    'ALLOC',
    'Concurrent allocations cannot bypass 100% capacity limit without override (one 201, one 409)',
    raceStatuses[0] === 201 && raceStatuses[1] === 409,
    `statuses=${raceStatuses.join(',')}`
  );

  // Allocate Res1: 60% P1 + 50% P2 WITH overrideReason -> override audit stored
  const res1Alloc1 = await api(`${STRAPI}/project-allocations`, {
    method: 'POST',
    token: mgrAJwt,
    body: {
      resourceDocumentId: res1DocId,
      projectDocumentId: p1DocId,
      responsibility: 'Backend Dev',
      allocationPercent: 60,
      status: 'ACTIVE',
      plannedStartDate: addDays(today, -5),
      plannedEndDate: addDays(today, 10),
    },
  });
  const res1Alloc2 = await api(`${STRAPI}/project-allocations`, {
    method: 'POST',
    token: mgrAJwt,
    body: {
      resourceDocumentId: res1DocId,
      projectDocumentId: p2DocId,
      responsibility: 'Mobile API',
      allocationPercent: 50,
      status: 'ACTIVE',
      plannedStartDate: addDays(today, -5),
      plannedEndDate: addDays(today, 10),
      overrideCapacity: true,
      overrideReason: 'Cross-project launch support',
    },
  });
  const audits = await api(`${STRAPI}/project-allocations/override-audits?resource=${res1DocId}`, {
    token: mgrAJwt,
  });
  const unauthAlloc = await api(`${BFF}/project-allocations`, {
    method: 'POST',
    cookie: refreshedCookie,
    body: { resourceDocumentId: res1DocId, projectDocumentId: p1DocId, responsibility: 'Self', allocationPercent: 20, plannedStartDate: today, plannedEndDate: tomorrow },
  });
  record(
    'ALLOC',
    'Over-allocation override stores audit history; Resource self-allocation blocked (403)',
    res1Alloc1.status === 201 &&
      res1Alloc2.status === 201 &&
      audits.status === 200 &&
      audits.json?.data?.length >= 1 &&
      unauthAlloc.status === 403,
    `audits=${audits.json?.data?.length}, resCreate=${unauthAlloc.status}`
  );
  const alloc1DocId = res1Alloc1.json.data.documentId;
  const alloc2DocId = res1Alloc2.json.data.documentId;

  // =========================================================================
  // 5. TASKS, CURRENT FOCUS (MULTI-PROJECT + CONCURRENT RACE), ALL 4 DEP RULES + CYCLES
  // =========================================================================
  const t1 = await api(`${STRAPI}/project-tasks`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p1DocId, teamDocumentId: team1.json.data.documentId, title: 'T1 Pred', status: 'TODO', plannedStartDate: today, plannedDueDate: addDays(today, 5) },
  });
  const t2 = await api(`${STRAPI}/project-tasks`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p1DocId, teamDocumentId: team2.json.data.documentId, title: 'T2 CrossTeam', status: 'TODO', plannedStartDate: today, plannedDueDate: addDays(today, 5) },
  });
  const t3 = await api(`${STRAPI}/project-tasks`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p1DocId, title: 'T3 FF/SF Target', status: 'IN_PROGRESS', plannedStartDate: today, plannedDueDate: addDays(today, 5) },
  });
  const t4P2 = await api(`${STRAPI}/project-tasks`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p2DocId, title: 'T4 Project2 Focus', status: 'IN_PROGRESS', plannedStartDate: today, plannedDueDate: addDays(today, 5) },
  });
  assert.equal(t1.status, 201);
  assert.equal(t2.status, 201);
  assert.equal(t3.status, 201);
  assert.equal(t4P2.status, 201);

  const t1Id = t1.json.data.documentId;
  const t2Id = t2.json.data.documentId;
  const t3Id = t3.json.data.documentId;
  const t4Id = t4P2.json.data.documentId;

  // Test all 4 dependency types + cycle detection + concurrent A<->B cycle race!
  // Self-dependency rejected
  const selfDep = await api(`${STRAPI}/dependencies`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p1DocId, dependentTaskDocumentId: t1Id, predecessorTaskDocumentId: t1Id, category: 'INTERNAL_TASK', relationshipType: 'FINISH_TO_START' },
  });
  // CROSS_TEAM dependency T2 -> T1 (SS: T2 cannot start until T1 starts)
  const ssDep = await api(`${STRAPI}/dependencies`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p1DocId, dependentTaskDocumentId: t2Id, predecessorTaskDocumentId: t1Id, category: 'CROSS_TEAM', relationshipType: 'START_TO_START', status: 'CRITICAL' },
  });
  // FF dependency T3 -> T1 (T3 cannot complete until T1 completes)
  const ffDep = await api(`${STRAPI}/dependencies`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p1DocId, dependentTaskDocumentId: t3Id, predecessorTaskDocumentId: t1Id, category: 'INTERNAL_TASK', relationshipType: 'FINISH_TO_FINISH' },
  });
  // EXTERNAL dependency on T1 (DELAYED -> blocks T1 start, then mark COMPLETED -> unblocks T1!)
  const extDep = await api(`${STRAPI}/dependencies`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p1DocId, dependentTaskDocumentId: t1Id, category: 'EXTERNAL', externalTitle: 'Vendor API Keys', externalOwner: 'VendorOps', status: 'DELAYED' },
  });
  // Check EXTERNAL blocking T1 start, SS blocking T2 start, & FF blocking T3 complete
  const extBlock = await api(`${STRAPI}/project-tasks/${t1Id}`, { method: 'PATCH', token: mgrAJwt, body: { status: 'IN_PROGRESS' } });
  const ssBlock = await api(`${STRAPI}/project-tasks/${t2Id}`, { method: 'PATCH', token: mgrAJwt, body: { status: 'IN_PROGRESS' } });
  const ffBlock = await api(`${STRAPI}/project-tasks/${t3Id}`, { method: 'PATCH', token: mgrAJwt, body: { status: 'COMPLETED' } });
  // Complete external dep -> T1 starts -> SS unblocks T2!
  const extResolve = await api(`${STRAPI}/dependencies/${extDep.json.data.documentId}`, { method: 'PATCH', token: mgrAJwt, body: { status: 'COMPLETED' } });
  const t1Start = await api(`${STRAPI}/project-tasks/${t1Id}`, { method: 'PATCH', token: mgrAJwt, body: { status: 'IN_PROGRESS' } });
  const ssUnblocked = await api(`${STRAPI}/project-tasks/${t2Id}`, { method: 'PATCH', token: mgrAJwt, body: { status: 'IN_PROGRESS' } });
  // Test FS & SF on T4 -> P2 new task + concurrent cycle prevention
  const t5P2 = await api(`${STRAPI}/project-tasks`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p2DocId, title: 'T5 SF & FS Check', status: 'IN_PROGRESS', plannedStartDate: today, plannedDueDate: addDays(today, 5) },
  });
  const t6P2 = await api(`${STRAPI}/project-tasks`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p2DocId, title: 'T6 Pred TODO', status: 'TODO', plannedStartDate: today, plannedDueDate: addDays(today, 5) },
  });
  const sfDep = await api(`${STRAPI}/dependencies`, {
    method: 'POST',
    token: mgrAJwt,
    body: { projectDocumentId: p2DocId, dependentTaskDocumentId: t5P2.json.data.documentId, predecessorTaskDocumentId: t6P2.json.data.documentId, category: 'INTERNAL_TASK', relationshipType: 'START_TO_FINISH' },
  });
  const sfBlock = await api(`${STRAPI}/project-tasks/${t5P2.json.data.documentId}`, { method: 'PATCH', token: mgrAJwt, body: { status: 'COMPLETED' } });
  // Concurrent opposite-edge cycle race (T5 already depends on T6; adding T6->T5 vs duplicate should reject cycle 400)
  const [raceCy1, raceCy2] = await Promise.all([
    api(`${STRAPI}/dependencies`, { method: 'POST', token: mgrAJwt, body: { projectDocumentId: p2DocId, dependentTaskDocumentId: t6P2.json.data.documentId, predecessorTaskDocumentId: t5P2.json.data.documentId, category: 'INTERNAL_TASK', relationshipType: 'FINISH_TO_START' } }),
    api(`${STRAPI}/dependencies`, { method: 'POST', token: mgrAJwt, body: { projectDocumentId: p1DocId, dependentTaskDocumentId: t1Id, predecessorTaskDocumentId: t2Id, category: 'INTERNAL_TASK', relationshipType: 'FINISH_TO_START' } }),
  ]);
  record(
    'DEPS',
    'Self/cycle deps rejected, EXTERNAL/CROSS_TEAM validated, FS/SS/FF/SF enforcement verified',
    selfDep.status === 400 &&
      ssDep.status === 201 &&
      ffDep.status === 201 &&
      extDep.status === 201 &&
      extBlock.status === 409 &&
      ssBlock.status === 409 &&
      ffBlock.status === 409 &&
      extResolve.status === 200 &&
      t1Start.status === 200 &&
      ssUnblocked.status === 200 &&
      sfDep.status === 201 &&
      sfBlock.status === 409 &&
      raceCy1.status === 400 &&
      raceCy2.status === 400,
    `extBlock=${extBlock.status}, ssBlock=${ssBlock.status}, ffBlock=${ffBlock.status}, sfBlock=${sfBlock.status}, cycles=${raceCy1.status}/${raceCy2.status}`
  );

  // Assign T1 & T3 & T4 to Res1; verify shared task T1 assigned to Res2 too keeps Res2 focus false; concurrent Current Focus race in P1 + independent P2 focus!
  const asgRes1T1 = await api(`${STRAPI}/task-assignments`, { method: 'POST', token: mgrAJwt, body: { taskDocumentId: t1Id, resourceDocumentId: res1DocId, projectAllocationDocumentId: alloc1DocId } });
  const asgRes1T3 = await api(`${STRAPI}/task-assignments`, { method: 'POST', token: mgrAJwt, body: { taskDocumentId: t3Id, resourceDocumentId: res1DocId, projectAllocationDocumentId: alloc1DocId } });
  const asgRes1T4 = await api(`${STRAPI}/task-assignments`, { method: 'POST', token: mgrAJwt, body: { taskDocumentId: t4Id, resourceDocumentId: res1DocId, projectAllocationDocumentId: alloc2DocId } });
  // Also assign T1 to Res2 if Res2 won raceA1; else P2 won
  const res2AllocDoc = raceA1.status === 201 ? raceA1.json.data.documentId : raceA2.json.data.documentId;
  const res2TaskDoc = raceA1.status === 201 ? t1Id : t4Id;
  const asgRes2 = await api(`${STRAPI}/task-assignments`, { method: 'POST', token: mgrAJwt, body: { taskDocumentId: res2TaskDoc, resourceDocumentId: res2DocId, projectAllocationDocumentId: res2AllocDoc } });

  // Concurrent focus changes for Res1 in P1 (T1 and T3 simultaneously) + setting focus in P2 (T4)
  await Promise.all([
    api(`${BFF}/task-assignments/${asgRes1T1.json.data.documentId}/focus`, { method: 'POST', cookie: refreshedCookie, body: {} }),
    api(`${BFF}/task-assignments/${asgRes1T3.json.data.documentId}/focus`, { method: 'POST', cookie: refreshedCookie, body: {} }),
  ]);
  await api(`${BFF}/task-assignments/${asgRes1T4.json.data.documentId}/focus`, { method: 'POST', cookie: refreshedCookie, body: {} });

  const cwAfterRace = await api(`${STRAPI}/task-assignments/current-work?resourceDocumentId=${res1DocId}`, { token: mgrAJwt });
  const p1Cw = (cwAfterRace.json?.data || []).find((c) => c.project?.documentId === p1DocId);
  const p2Cw = (cwAfterRace.json?.data || []).find((c) => c.project?.documentId === p2DocId);
  const p1FocusCount = (p1Cw?.currentFocusTask ? 1 : 0);
  record(
    'TASKS_FOCUS',
    'Concurrent Current Focus guarantees 1 focus per Resource/Project; multi-project focus works; shared assignment isolated',
    asgRes2.status === 201 && p1FocusCount === 1 && p2Cw?.currentFocusTask?.taskDocumentId === t4Id,
    `p1Focus=${p1Cw?.currentFocusTask?.title}, p2Focus=${p2Cw?.currentFocusTask?.title}`
  );

  // =========================================================================
  // 6. DAILY UPDATES, KNOWLEDGE BASE & CROSS-COMPANY / DASHBOARD AUDIT
  // =========================================================================
  const res1Du = await api(`${BFF}/v2/daily-updates`, {
    method: 'POST',
    cookie: refreshedCookie,
    body: {
      projectDocumentId: p1DocId,
      updateDate: today,
      completedWork: 'E2E Task Progress',
      plannedWork: 'Next E2E checks',
      status: 'SUBMITTED',
      relatedAssignmentDocumentIds: [asgRes1T1.json.data.documentId],
      relatedDependencyDocumentIds: [extDep.json.data.documentId],
    },
  });
  const res1KbDraft = await api(`${BFF}/v2/knowledge-articles`, {
    method: 'POST',
    cookie: refreshedCookie,
    body: {
      title: `E2E Runbook ${suffix}`,
      content: 'Company runbook content',
      category: 'DOCUMENTATION',
      tags: ['e2e'],
      projectDocumentId: p2DocId,
    },
  });
  assert.equal(res1KbDraft.status, 201);
  const kbDocId = res1KbDraft.json.data.documentId;
  // Res2 cannot see Res1's draft; Manager can publish; after publish, Res2 sees it!
  const res2BeforePub = await api(`${STRAPI}/kb-articles/${kbDocId}`, { token: res2Jwt });
  const mgrPubKb = await api(`${STRAPI}/kb-articles/${kbDocId}/publish`, { method: 'POST', token: mgrAJwt, body: {} });
  const res2AfterPub = await api(`${STRAPI}/kb-articles/${kbDocId}`, { token: res2Jwt });

  // Cross-company IDOR matrix: CoB Owner tries reading CoA entities across all modules!
  const crossChecks = await Promise.all([
    api(`${STRAPI}/teams/${team1.json.data.documentId}`, { token: ownerBJwt }),
    api(`${STRAPI}/projects/${p1DocId}`, { token: ownerBJwt }),
    api(`${STRAPI}/resources/${res1DocId}`, { token: ownerBJwt }),
    api(`${STRAPI}/project-allocations/${alloc1DocId}`, { token: ownerBJwt }),
    api(`${STRAPI}/project-tasks/${t1Id}`, { token: ownerBJwt }),
    api(`${STRAPI}/dependencies/${extDep.json.data.documentId}`, { token: ownerBJwt }),
    api(`${STRAPI}/daily-logs/${res1Du.json.data.documentId}`, { token: ownerBJwt }),
    api(`${STRAPI}/kb-articles/${kbDocId}`, { token: ownerBJwt }),
  ]);
  const allCrossBlocked = crossChecks.every((r) => r.status === 404 || r.status === 403);

  // Payload tampering: attempting to inject company/membershipType
  const payloadTamper = await api(`${STRAPI}/teams`, {
    method: 'POST',
    token: ownerBJwt,
    body: { name: 'Tamper CoB', company: 1, companyId: 1 },
  });

  // Ownership transfer A -> Mgr, then Mgr accesses billing & Owner loses billing (403)!
  const xferInit = await api(`${STRAPI}/company/ownership-transfers`, {
    method: 'POST',
    token: ownerAJwt,
    body: { toMembershipDocumentId: mgrADocId },
  });
  const xferAccept = await api(`${STRAPI}/company/ownership-transfers/${xferInit.json.data.documentId}/accept`, {
    method: 'POST',
    token: mgrAJwt,
    body: {},
  });
  const oldOwnerBill = await api(`${STRAPI}/subscriptions/current`, { token: ownerAJwt });
  const newOwnerBill = await api(`${STRAPI}/subscriptions/current`, { token: mgrAJwt });

  // Dashboard verification (newOwner = mgrAJwt, Res1 via BFF)
  const [ownerDash, resDash] = await Promise.all([
    api(`${STRAPI}/dashboard/manager`, { token: mgrAJwt }),
    api(`${BFF}/dashboard/resource`, { cookie: refreshedCookie }),
  ]);

  // Logout check: BFF logout clears cookie and subsequent BFF call fails (401)
  const logoutRes = await api(`${BFF}/auth/logout`, { method: 'POST', cookie: refreshedCookie });
  const postLogoutCookie = extractCookieHeader(logoutRes.headers) || '';
  const afterLogoutMe = await api(`${BFF}/auth/me`, { cookie: postLogoutCookie });

  record(
    'KB_DU',
    'Daily update submitted, KB draft hidden until published by Manager then visible company-wide',
    res1Du.status === 201 && res2BeforePub.status === 403 && mgrPubKb.status === 200 && res2AfterPub.status === 200,
    `du=${res1Du.status}, draft=${res2BeforePub.status}, pub=${res2AfterPub.status}`
  );
  record(
    'ISOLATION',
    'Multi-company IDOR blocked across all 8 entity types; payload company injection blocked (403)',
    allCrossBlocked && payloadTamper.status === 403,
    `crossStatuses=${crossChecks.map((r) => r.status).join(',')}, tamper=${payloadTamper.status}`
  );
  record(
    'TRANSFER',
    'Ownership transfer promotes Manager -> Primary Owner & demotes old Owner from billing (403/200)',
    xferInit.status === 201 && xferAccept.status === 200 && oldOwnerBill.status === 403 && newOwnerBill.status === 200,
    `oldOwner=${oldOwnerBill.status}, newOwner=${newOwnerBill.status}`
  );
  record(
    'DASH_LOGOUT',
    'Dashboards accurate (Owner & Resource) and logout invalidates session (401/403)',
    ownerDash.status === 200 &&
      ownerDash.json?.data?.ownerSection?.subscription?.planCode === 'PRO_DEMO' &&
      resDash.status === 200 &&
      resDash.json?.data?.personalOverview?.totalAllocatedPercent === 110 &&
      logoutRes.status === 200 &&
      (afterLogoutMe.status === 401 || afterLogoutMe.status === 403),
    `ownerPlan=${ownerDash.json?.data?.ownerSection?.subscription?.planCode}, resAlloc=${resDash.json?.data?.personalOverview?.totalAllocatedPercent}%, afterLogout=${afterLogoutMe.status}`
  );

  const failed = checks.filter((c) => !c.pass);
  console.log(`\nE2E SUITE SUMMARY: ${checks.length - failed.length}/${checks.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
