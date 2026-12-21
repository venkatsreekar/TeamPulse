/**
 * Team Pulse — Reusable Demo Data Seed Script
 *
 * Works against both local dev and deployed Vercel BFF URLs (zero extra deps,
 * zero DB credentials needed, zero automatic boot side-effects).
 *
 * Usage:
 *   node backend/scripts/seed-demo.mjs https://frontend-jet-delta-97.vercel.app
 *   node backend/scripts/seed-demo.mjs http://127.0.0.1:3000
 *
 * Optional env overrides:
 *   DEMO_PASSWORD="Password123!"
 *   DEMO_COMPANY="Acme Technologies"
 *   DEMO_EMAIL_SUFFIX=""   (set e.g. "2" to avoid colliding with existing accounts)
 */

const BASE_URL = (process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const PASSWORD = process.env.DEMO_PASSWORD || 'Password123!';
const COMPANY_NAME = process.env.DEMO_COMPANY || 'Acme Technologies';
const SUFFIX = process.env.DEMO_EMAIL_SUFFIX || '';

function kolkataDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400_000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${day}`;
}

function makeClient() {
  let cookie = '';
  return {
    getCookie: () => cookie,
    async req(method, path, body) {
      const res = await fetch(`${BASE_URL}/api${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Origin: BASE_URL,
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
      if (setCookies.length > 0) {
        const jar = new Map(
          cookie
            .split(';')
            .map((s) => s.trim())
            .filter(Boolean)
            .map((pair) => {
              const idx = pair.indexOf('=');
              return [pair.slice(0, idx), pair.slice(idx + 1)];
            })
        );
        for (const sc of setCookies) {
          const kv = sc.split(';')[0];
          const idx = kv.indexOf('=');
          if (idx > 0) jar.set(kv.slice(0, idx).trim(), kv.slice(idx + 1).trim());
        }
        cookie = Array.from(jar.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join('; ');
      }
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text };
      }
      return { status: res.status, ok: res.ok, json };
    },
  };
}

function expectOk(res, label) {
  if (!res.ok) {
    throw new Error(`${label} failed (${res.status}): ${JSON.stringify(res.json)}`);
  }
  return res.json;
}

(async () => {
  const today = kolkataDate(0);
  const startMinus2 = kolkataDate(-2);
  const endPlus14 = kolkataDate(14);
  const duePlus5 = kolkataDate(5);
  const duePlus10 = kolkataDate(10);

  const ownerEmail = `primaryowner${SUFFIX}@gmail.com`;
  const mayaEmail = `manager${SUFFIX}@gmail.com`;
  const prabhaEmail = `prabha${SUFFIX}@gmail.com`;

  const team1Resources = [
    { displayName: 'Ray', email: `ray${SUFFIX}@gmail.com`, resp: 'API Architect' },
    { displayName: 'Sam', email: `sam${SUFFIX}@gmail.com`, resp: 'Backend Engineer' },
    { displayName: 'Priya', email: `priya${SUFFIX}@gmail.com`, resp: 'Frontend Engineer' },
  ];
  const team2Resources = [
    { displayName: 'Nina', email: `nina${SUFFIX}@gmail.com`, resp: 'QA Lead' },
    { displayName: 'Arjun', email: `arjun${SUFFIX}@gmail.com`, resp: 'Test Automation' },
    { displayName: 'Mia', email: `mia${SUFFIX}@gmail.com`, resp: 'UI Engineer' },
  ];

  console.log(`\nSeeding Team Pulse demo data at ${BASE_URL} ...`);

  // 1. Primary Owner signup + Free Trial activation
  const owner = makeClient();
  const signupRes = await owner.req('POST', '/auth/manager/signup', {
    companyName: COMPANY_NAME,
    displayName: 'Alex',
    email: ownerEmail,
    password: PASSWORD,
    designation: 'Company Owner',
    department: 'Leadership',
  });
  if (signupRes.status === 409) {
    console.log(`• Account ${ownerEmail} already exists — signing in to complete seeding...`);
    expectOk(
      await owner.req('POST', '/auth/manager/login', {
        identifier: ownerEmail,
        password: PASSWORD,
      }),
      'Primary Owner login'
    );
  } else {
    expectOk(signupRes, 'Primary Owner signup');
    console.log(`✓ Created company "${COMPANY_NAME}" and Primary Owner: ${ownerEmail}`);
  }

  expectOk(
    await owner.req('POST', '/onboarding/select-plan', {
      planCode: 'FREE_TRIAL',
      billingCycle: 'TRIAL_14_DAYS',
    }),
    'Activate FREE_TRIAL'
  );
  console.log('✓ Activated FREE_TRIAL subscription');

  // 2. Create 2 Managers (Maya and Prabha)
  const mayaMember = expectOk(
    await owner.req('POST', '/company/members', {
      displayName: 'Maya',
      email: mayaEmail,
      password: PASSWORD,
      membershipType: 'MANAGER',
      designation: 'Engineering Manager',
      department: 'Platform',
    }),
    'Create Manager Maya'
  ).data;
  const prabhaMember = expectOk(
    await owner.req('POST', '/company/members', {
      displayName: 'Prabha',
      email: prabhaEmail,
      password: PASSWORD,
      membershipType: 'MANAGER',
      designation: 'Delivery Manager',
      department: 'QA & Delivery',
    }),
    'Create Manager Prabha'
  ).data;
  console.log(`✓ Created Managers: ${mayaEmail} (Maya), ${prabhaEmail} (Prabha)`);

  // 3. Invite & signup 6 Resources (3 + 3)
  const resourceClients = new Map();
  const resourceDocIds = new Map();

  for (const r of [...team1Resources, ...team2Resources]) {
    const inv = expectOk(
      await owner.req('POST', '/company/invitations', {
        email: r.email,
        displayName: r.displayName,
        invitedRole: 'RESOURCE',
        designation: r.resp,
        department: 'Engineering',
      }),
      `Invite ${r.displayName}`
    );
    const token = inv.inviteToken;
    if (!token) throw new Error(`Missing inviteToken for ${r.email}`);

    const rc = makeClient();
    const joined = expectOk(
      await rc.req('POST', '/auth/resource/signup', {
        token,
        displayName: r.displayName,
        email: r.email,
        password: PASSWORD,
        designation: r.resp,
        department: 'Engineering',
      }),
      `Signup Resource ${r.displayName}`
    );
    resourceClients.set(r.email, rc);
    resourceDocIds.set(r.email, joined.user.membership.documentId);
  }
  console.log(`✓ Created 6 Resources (${[...team1Resources, ...team2Resources].map((r) => r.displayName).join(', ')})`);

  // 4. Create 2 Teams (1 managed by Maya, 1 managed by Prabha)
  const team1 = expectOk(
    await owner.req('POST', '/teams', {
      name: 'Platform Engineering',
      description: 'Core APIs, authentication, and backend infrastructure.',
      memberDocumentIds: team1Resources.map((r) => resourceDocIds.get(r.email)),
      managerDocumentIds: [mayaMember.documentId],
    }),
    'Create Team Platform Engineering'
  ).data;

  const team2 = expectOk(
    await owner.req('POST', '/teams', {
      name: 'QA & Delivery',
      description: 'Quality assurance, UI polish, and customer portal delivery.',
      memberDocumentIds: team2Resources.map((r) => resourceDocIds.get(r.email)),
      managerDocumentIds: [prabhaMember.documentId],
    }),
    'Create Team QA & Delivery'
  ).data;
  console.log('✓ Created 2 Teams: Platform Engineering (Maya), QA & Delivery (Prabha)');

  // 5. Create 2 Projects (1 per Manager)
  const proj1 = expectOk(
    await owner.req('POST', '/projects', {
      name: 'Cloud Core',
      projectKey: `CORE${SUFFIX}`.toUpperCase(),
      description: 'API gateway, auth services, and cloud infrastructure.',
      status: 'ACTIVE',
      priority: 'HIGH',
      plannedStartDate: startMinus2,
      targetEndDate: endPlus14,
      teamDocumentIds: [team1.documentId],
      managerDocumentIds: [mayaMember.documentId],
    }),
    'Create Project Cloud Core'
  ).data;

  const proj2 = expectOk(
    await owner.req('POST', '/projects', {
      name: 'Customer Portal',
      projectKey: `PORTAL${SUFFIX}`.toUpperCase(),
      description: 'Customer-facing dashboard, testing, and release readiness.',
      status: 'ACTIVE',
      priority: 'MEDIUM',
      plannedStartDate: startMinus2,
      targetEndDate: endPlus14,
      teamDocumentIds: [team2.documentId],
      managerDocumentIds: [prabhaMember.documentId],
    }),
    'Create Project Customer Portal'
  ).data;
  console.log(`✓ Created 2 Projects: ${proj1.name} (Maya), ${proj2.name} (Prabha)`);

  // 6. Allocate all 6 Resources to their respective projects
  const allocDocIds = new Map();
  for (const r of team1Resources) {
    const a = expectOk(
      await owner.req('POST', '/project-allocations', {
        resourceDocumentId: resourceDocIds.get(r.email),
        projectDocumentId: proj1.documentId,
        responsibility: r.resp,
        allocationPercent: 60,
        status: 'ACTIVE',
        plannedStartDate: startMinus2,
        plannedEndDate: endPlus14,
      }),
      `Allocate ${r.displayName} to Cloud Core`
    ).data;
    allocDocIds.set(r.email, a.documentId);
  }
  for (const r of team2Resources) {
    const a = expectOk(
      await owner.req('POST', '/project-allocations', {
        resourceDocumentId: resourceDocIds.get(r.email),
        projectDocumentId: proj2.documentId,
        responsibility: r.resp,
        allocationPercent: 60,
        status: 'ACTIVE',
        plannedStartDate: startMinus2,
        plannedEndDate: endPlus14,
      }),
      `Allocate ${r.displayName} to Customer Portal`
    ).data;
    allocDocIds.set(r.email, a.documentId);
  }
  console.log('✓ Allocated all 6 Resources to their projects');

  // 7. Create Tasks, Task Assignments, and Current Focus
  const t1 = expectOk(
    await owner.req('POST', '/project-tasks', {
      projectDocumentId: proj1.documentId,
      teamDocumentId: team1.documentId,
      title: 'Build Auth Gateway',
      description: 'Implement JWT validation and rate limiting.',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      progressPercent: 70,
      plannedStartDate: startMinus2,
      plannedDueDate: duePlus5,
    }),
    'Create task Build Auth Gateway'
  ).data;

  const t2 = expectOk(
    await owner.req('POST', '/project-tasks', {
      projectDocumentId: proj1.documentId,
      teamDocumentId: team1.documentId,
      title: 'Deploy Production Cluster',
      description: 'Finalize deployment after auth gateway completes.',
      status: 'TODO',
      priority: 'CRITICAL',
      progressPercent: 0,
      plannedStartDate: duePlus5,
      plannedDueDate: duePlus10,
    }),
    'Create task Deploy Production Cluster'
  ).data;

  const t3 = expectOk(
    await owner.req('POST', '/project-tasks', {
      projectDocumentId: proj2.documentId,
      teamDocumentId: team2.documentId,
      title: 'Regression Test Suite',
      description: 'End-to-end checks for login, teams, and daily updates.',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      progressPercent: 55,
      plannedStartDate: startMinus2,
      plannedDueDate: duePlus5,
    }),
    'Create task Regression Test Suite'
  ).data;

  const rayEmail = team1Resources[0].email;
  const ninaEmail = team2Resources[0].email;

  const rayAssign = expectOk(
    await owner.req('POST', '/task-assignments', {
      taskDocumentId: t1.documentId,
      resourceDocumentId: resourceDocIds.get(rayEmail),
      projectAllocationDocumentId: allocDocIds.get(rayEmail),
    }),
    'Assign Ray to Build Auth Gateway'
  ).data;

  const ninaAssign = expectOk(
    await owner.req('POST', '/task-assignments', {
      taskDocumentId: t3.documentId,
      resourceDocumentId: resourceDocIds.get(ninaEmail),
      projectAllocationDocumentId: allocDocIds.get(ninaEmail),
    }),
    'Assign Nina to Regression Test Suite'
  ).data;

  // Set Current Focus via each Resource's own session
  const rayClient = resourceClients.get(rayEmail);
  const ninaClient = resourceClients.get(ninaEmail);
  expectOk(await rayClient.req('POST', `/task-assignments/${rayAssign.documentId}/focus`, {}), 'Ray Current Focus');
  expectOk(await ninaClient.req('POST', `/task-assignments/${ninaAssign.documentId}/focus`, {}), 'Nina Current Focus');
  console.log('✓ Created Tasks, Task Assignments, and Current Focus (Ray & Nina)');

  // 8. Create 1 Dependency on Cloud Core
  const dep = expectOk(
    await owner.req('POST', '/dependencies', {
      projectDocumentId: proj1.documentId,
      dependentTaskDocumentId: t2.documentId,
      predecessorTaskDocumentId: t1.documentId,
      category: 'INTERNAL_TASK',
      relationshipType: 'FINISH_TO_START',
      status: 'IN_PROGRESS',
      description: 'Cluster deployment waits for Auth Gateway completion.',
      expectedDate: duePlus5,
    }),
    'Create Dependency'
  ).data;
  console.log('✓ Created Dependency on Cloud Core');

  // 9. Create Today's Daily Updates (1 SUBMITTED for Ray, 1 DRAFT for Nina)
  const rayLog = expectOk(
    await rayClient.req('POST', '/v2/daily-updates', {
      projectDocumentId: proj1.documentId,
      updateDate: today,
      completedWork: 'Completed JWT verification and session refresh tests.',
      plannedWork: 'Finalize rate-limiting rules and gateway metrics.',
      relatedAssignmentDocumentIds: [rayAssign.documentId],
      relatedDependencyDocumentIds: [dep.documentId],
    }),
    'Ray Daily Update'
  ).data;
  expectOk(await rayClient.req('POST', `/v2/daily-updates/${rayLog.documentId}/submit`, {}), 'Submit Ray Daily Update');

  expectOk(
    await ninaClient.req('POST', '/v2/daily-updates', {
      projectDocumentId: proj2.documentId,
      updateDate: today,
      completedWork: 'Verified Manager and Resource login isolation.',
      plannedWork: 'Run allocation and task progress regression checks.',
      relatedAssignmentDocumentIds: [ninaAssign.documentId],
    }),
    'Nina Daily Update (Draft)'
  );
  console.log('✓ Created Daily Updates (Ray SUBMITTED, Nina DRAFT)');

  console.log('\n=== DEMO CREDENTIALS (Password for all: ' + PASSWORD + ') ===');
  console.log(`Primary Owner : ${ownerEmail} (Alex)`);
  console.log(`Manager 1     : ${mayaEmail} (Maya)   -> Platform Engineering / ${proj1.name}`);
  console.log(`Manager 2     : ${prabhaEmail} (Prabha) -> QA & Delivery / ${proj2.name}`);
  console.log(`Team 1 Res    : ${team1Resources.map((r) => `${r.displayName} <${r.email}>`).join(', ')}`);
  console.log(`Team 2 Res    : ${team2Resources.map((r) => `${r.displayName} <${r.email}>`).join(', ')}`);
  console.log('\nDone!\n');
})().catch((err) => {
  console.error('\nSeed failed:', err.message);
  process.exit(1);
});
