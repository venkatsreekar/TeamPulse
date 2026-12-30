import type { Core } from '@strapi/strapi';

const ROLE_UID = 'plugin::users-permissions.role';
const PERMISSION_UID = 'plugin::users-permissions.permission';
const USER_UID = 'plugin::users-permissions.user';
const TEAM_PROFILE_UID = 'api::team-profile.team-profile';

const ROLE_DEFINITIONS = [
  {
    name: 'Admin',
    type: 'admin',
    description: 'Full administrative and operational access across TeamPulse',
  },
  {
    name: 'Team Lead',
    type: 'team_lead',
    description: 'Manages tasks, reviews daily updates, assigns blockers, and curates knowledge',
  },
  {
    name: 'Developer',
    type: 'developer',
    description: 'Works on assigned tasks, submits daily updates, reports/resolves blockers, and shares knowledge',
  },
  {
    name: 'Tester',
    type: 'tester',
    description: 'Works on assigned tasks, submits daily updates, reports/resolves blockers, and shares knowledge',
  },
  {
    name: 'Primary Owner',
    type: 'primary_owner',
    description: 'Company Primary Owner with full operational, manager-management, and ownership permissions',
  },
  {
    name: 'Manager',
    type: 'manager',
    description: 'Company Manager with operational permissions excluding Manager creation or removal',
  },
  {
    name: 'Resource',
    type: 'resource',
    description: 'Company Resource with resource-level workspace permissions',
  },
] as const;

const CONTRIBUTOR_PERMISSION_ACTIONS: string[] = [
  'plugin::users-permissions.auth.callback',
  'plugin::users-permissions.auth.logout',
  'plugin::users-permissions.user.me',
  'api::task.task.find',
  'api::task.task.findOne',
  'api::task.task.update',
  'api::daily-update.daily-update.find',
  'api::daily-update.daily-update.findOne',
  'api::daily-update.daily-update.create',
  'api::daily-update.daily-update.update',
  'api::blocker.blocker.find',
  'api::blocker.blocker.findOne',
  'api::blocker.blocker.create',
  'api::blocker.blocker.update',
  'api::knowledge-article.knowledge-article.find',
  'api::knowledge-article.knowledge-article.findOne',
  'api::knowledge-article.knowledge-article.create',
  'api::knowledge-article.knowledge-article.update',
  'api::team-member.team-member.find',
  'api::team-member.team-member.findOne',
  'api::dashboard.dashboard.summary',
];

const V2_MANAGER_PERMISSION_ACTIONS: string[] = [
  'plugin::users-permissions.auth.callback',
  'plugin::users-permissions.auth.logout',
  'plugin::users-permissions.user.me',
  'api::company.company.current',
  'api::company.company.updateCurrent',
  'api::company.company.findOne',
  'api::company-membership.company-membership.find',
  'api::company-membership.company-membership.findOne',
  'api::company-membership.company-membership.updateStatus',
  'api::company-membership.company-membership.remove',
  'api::company-invitation.company-invitation.find',
  'api::company-invitation.company-invitation.create',
  'api::company-invitation.company-invitation.revoke',
  'api::ownership-transfer-request.ownership-transfer-request.find',
  'api::ownership-transfer-request.ownership-transfer-request.accept',
  'api::team.team.find',
  'api::team.team.findOne',
  'api::team.team.create',
  'api::team.team.update',
  'api::team.team.archive',
  'api::team.team.updateMembers',
  'api::team.team.updateManagers',
  'api::project.project.find',
  'api::project.project.findOne',
  'api::project.project.tracking',
  'api::project.project.create',
  'api::project.project.update',
  'api::project.project.archive',
  'api::resource.resource.find',
  'api::resource.resource.findOne',
  'api::resource.resource.me',
  'api::project-allocation.project-allocation.find',
  'api::project-allocation.project-allocation.findOne',
  'api::project-allocation.project-allocation.create',
  'api::project-allocation.project-allocation.update',
  'api::project-allocation.project-allocation.cancel',
  'api::project-task.project-task.find',
  'api::project-task.project-task.findOne',
  'api::project-task.project-task.create',
  'api::project-task.project-task.update',
  'api::project-task.project-task.cancel',
  'api::task-assignment.task-assignment.find',
  'api::task-assignment.task-assignment.findOne',
  'api::task-assignment.task-assignment.create',
  'api::task-assignment.task-assignment.remove',
  'api::task-assignment.task-assignment.setFocus',
  'api::task-assignment.task-assignment.clearFocus',
  'api::task-assignment.task-assignment.currentWork',
  'api::dependency.dependency.find',
  'api::dependency.dependency.findOne',
  'api::dependency.dependency.create',
  'api::dependency.dependency.update',
  'api::daily-log.daily-log.find',
  'api::daily-log.daily-log.findOne',
  'api::daily-log.daily-log.missing',
  'api::daily-plan.daily-plan.roster',
  'api::daily-plan.daily-plan.weeklySummary',
  'api::daily-plan.daily-plan.resourceDetail',
  'api::daily-plan.daily-plan.history',
  'api::daily-plan.daily-plan.reminders',
  'api::daily-plan.daily-plan.dismissReminder',
  'api::manager-follow-up.manager-follow-up.find',
  'api::manager-follow-up.manager-follow-up.create',
  'api::manager-follow-up.manager-follow-up.update',
  'api::company.company.updateCurrent',
  'api::project-issue.project-issue.find',
  'api::project-issue.project-issue.findOne',
  'api::project-issue.project-issue.create',
  'api::project-issue.project-issue.update',
  'api::project-issue.project-issue.addComment',
  'api::kb-article.kb-article.find',
  'api::kb-article.kb-article.findOne',
  'api::kb-article.kb-article.create',
  'api::kb-article.kb-article.update',
  'api::kb-article.kb-article.publish',
  'api::kb-article.kb-article.archive',
  'api::kb-article.kb-article.delete',
  'plugin::upload.content-api.upload',
  'api::dashboard.dashboard.manager',
  'api::task-issue.task-issue.find',
  'api::task-issue.task-issue.findOne',
  'api::task-issue.task-issue.create',
  'api::task-issue.task-issue.update',
  'api::task-issue.task-issue.addComment',
  'api::issue-notification.issue-notification.find',
  'api::issue-notification.issue-notification.markRead',
  'api::issue-notification.issue-notification.markAllRead',
];

const V2_OWNER_PERMISSION_ACTIONS: string[] = [
  ...V2_MANAGER_PERMISSION_ACTIONS,
  'api::company.company.updateCurrent',
  'api::company-membership.company-membership.create',
  'api::company-onboarding.company-onboarding.selectPlan',
  'api::company-onboarding.company-onboarding.checkout',
  'api::subscription.subscription.current',
  'api::ownership-transfer-request.ownership-transfer-request.create',
  'api::ownership-transfer-request.ownership-transfer-request.cancel',
];

const V2_RESOURCE_PERMISSION_ACTIONS: string[] = [
  'plugin::users-permissions.auth.callback',
  'plugin::users-permissions.auth.logout',
  'plugin::users-permissions.user.me',
  'api::company.company.current',
  'api::company.company.findOne',
  'api::company-membership.company-membership.find',
  'api::company-membership.company-membership.findOne',
  'api::team.team.find',
  'api::team.team.findOne',
  'api::resource.resource.me',
  'api::project-allocation.project-allocation.find',
  'api::project-allocation.project-allocation.findOne',
  'api::project.project.findOne',
  'api::project-task.project-task.find',
  'api::project-task.project-task.findOne',
  'api::project-task.project-task.update',
  'api::task-assignment.task-assignment.find',
  'api::task-assignment.task-assignment.findOne',
  'api::task-assignment.task-assignment.setFocus',
  'api::task-assignment.task-assignment.clearFocus',
  'api::dependency.dependency.find',
  'api::dependency.dependency.findOne',
  'api::daily-log.daily-log.find',
  'api::daily-log.daily-log.findOne',
  'api::daily-log.daily-log.create',
  'api::daily-log.daily-log.update',
  'api::daily-log.daily-log.submit',
  'api::daily-plan.daily-plan.myDay',
  'api::daily-plan.daily-plan.history',
  'api::daily-plan.daily-plan.reminders',
  'api::daily-plan.daily-plan.dismissReminder',
  'api::daily-plan.daily-plan.submitMorning',
  'api::daily-plan.daily-plan.revisePlan',
  'api::daily-plan.daily-plan.submitEod',
  'api::project-issue.project-issue.find',
  'api::project-issue.project-issue.findOne',
  'api::project-issue.project-issue.create',
  'api::project-issue.project-issue.addComment',
  'api::task-issue.task-issue.find',
  'api::task-issue.task-issue.findOne',
  'api::task-issue.task-issue.create',
  'api::task-issue.task-issue.addComment',
  'api::kb-article.kb-article.find',
  'api::kb-article.kb-article.findOne',
  'api::kb-article.kb-article.create',
  'api::kb-article.kb-article.update',
  'plugin::upload.content-api.upload',
  'api::dashboard.dashboard.resource',
];

const ROLE_PERMISSION_ACTIONS: Record<string, string[]> = {
  public: [
    'plugin::users-permissions.auth.callback',
    'plugin::users-permissions.auth.refresh',
    'plugin::users-permissions.auth.logout',
  ],
  admin: [
    'plugin::users-permissions.auth.callback',
    'plugin::users-permissions.auth.logout',
    'plugin::users-permissions.user.me',
    'api::task.task.find',
    'api::task.task.findOne',
    'api::task.task.create',
    'api::task.task.update',
    'api::daily-update.daily-update.find',
    'api::daily-update.daily-update.findOne',
    'api::blocker.blocker.find',
    'api::blocker.blocker.findOne',
    'api::blocker.blocker.update',
    'api::knowledge-article.knowledge-article.find',
    'api::knowledge-article.knowledge-article.findOne',
    'api::knowledge-article.knowledge-article.create',
    'api::team-member.team-member.find',
    'api::team-member.team-member.findOne',
    'api::team-member.team-member.create',
    'api::team-member.team-member.activate',
    'api::team-member.team-member.deactivate',
    'api::team-member.team-member.updateRole',
    'api::dashboard.dashboard.summary',
  ],
  team_lead: [
    'plugin::users-permissions.auth.callback',
    'plugin::users-permissions.auth.logout',
    'plugin::users-permissions.user.me',
    'api::task.task.find',
    'api::task.task.findOne',
    'api::task.task.create',
    'api::task.task.update',
    'api::daily-update.daily-update.find',
    'api::daily-update.daily-update.findOne',
    'api::blocker.blocker.find',
    'api::blocker.blocker.findOne',
    'api::blocker.blocker.update',
    'api::knowledge-article.knowledge-article.find',
    'api::knowledge-article.knowledge-article.findOne',
    'api::knowledge-article.knowledge-article.create',
    'api::knowledge-article.knowledge-article.update',
    'api::team-member.team-member.find',
    'api::team-member.team-member.findOne',
    'api::dashboard.dashboard.summary',
  ],
  developer: CONTRIBUTOR_PERMISSION_ACTIONS,
  tester: CONTRIBUTOR_PERMISSION_ACTIONS,
  primary_owner: V2_OWNER_PERMISSION_ACTIONS,
  manager: V2_MANAGER_PERMISSION_ACTIONS,
  resource: V2_RESOURCE_PERMISSION_ACTIONS,
};

async function ensureRolesAndPermissions(strapi: Core.Strapi) {
  const roleMap = new Map<string, any>();

  for (const def of ROLE_DEFINITIONS) {
    let role = await strapi.db.query(ROLE_UID).findOne({
      where: {
        $or: [{ type: def.type }, { name: def.name }],
      },
    });

    if (!role) {
      role = await strapi.db.query(ROLE_UID).create({
        data: {
          name: def.name,
          type: def.type,
          description: def.description,
        },
      });
    } else if (role.name !== def.name || role.type !== def.type) {
      role = await strapi.db.query(ROLE_UID).update({
        where: { id: role.id },
        data: { name: def.name, type: def.type, description: def.description },
      });
    }

    roleMap.set(def.type, role);
  }

  const publicRole = await strapi.db.query(ROLE_UID).findOne({
    where: { type: 'public' },
  });
  if (publicRole) {
    roleMap.set('public', publicRole);
  }

  // Disable open self-signup in 2.0 (onboarding happens via /onboarding/* endpoints)
  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const advanced = ((await pluginStore.get({ key: 'advanced' })) as Record<string, any>) ?? {};
  await pluginStore.set({
    key: 'advanced',
    value: {
      ...advanced,
      allow_register: false,
      email_confirmation: false,
      unique_email: true,
      default_role: 'resource',
    },
  });

  // Sync explicit role permissions (replaces existing permissions for managed roles)
  for (const [roleType, actions] of Object.entries(ROLE_PERMISSION_ACTIONS)) {
    const role = roleMap.get(roleType);
    if (!role) continue;

    const existing = await strapi.db.query(PERMISSION_UID).findMany({
      where: { role: role.id },
    });

    const existingActionSet = new Set(existing.map((p: any) => p.action));
    const targetActionSet = new Set(actions);

    for (const perm of existing) {
      if (!targetActionSet.has(perm.action)) {
        await strapi.db.query(PERMISSION_UID).delete({ where: { id: perm.id } });
      }
    }

    for (const action of actions) {
      if (!existingActionSet.has(action)) {
        await strapi.db.query(PERMISSION_UID).create({
          data: {
            action,
            role: role.id,
          },
        });
      }
    }
  }

  return roleMap;
}

async function ensureDatabaseConstraints(strapi: Core.Strapi) {
  const client = strapi.db.config.connection.client;
  if (client !== 'postgres') {
    return;
  }

  const knex = strapi.db.connection;

  // 1. User <-> TeamProfile 1-to-1 database-level constraint
  if (await knex.schema.hasTable('team_profiles_user_lnk')) {
    if (await knex.schema.hasColumn('team_profiles_user_lnk', 'user_id')) {
      await knex.raw(
        'CREATE UNIQUE INDEX IF NOT EXISTS team_profiles_user_lnk_user_id_uq ON team_profiles_user_lnk (user_id)'
      );
    }
    if (await knex.schema.hasColumn('team_profiles_user_lnk', 'team_profile_id')) {
      await knex.raw(
        'CREATE UNIQUE INDEX IF NOT EXISTS team_profiles_user_lnk_profile_id_uq ON team_profiles_user_lnk (team_profile_id)'
      );
    }
  }

  // 2. DailyUpdate (user, date) concurrency-safe database-level uniqueness
  if (
    (await knex.schema.hasTable('daily_updates')) &&
    (await knex.schema.hasColumn('daily_updates', 'unique_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS daily_updates_unique_key_uq ON daily_updates (unique_key) WHERE unique_key IS NOT NULL'
    );
  }

  // 3. KnowledgeArticle <-> sourceBlocker concurrency-safe 1-to-1 database-level uniqueness
  if (
    (await knex.schema.hasTable('knowledge_articles')) &&
    (await knex.schema.hasColumn('knowledge_articles', 'source_blocker_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS knowledge_articles_source_blocker_key_uq ON knowledge_articles (source_blocker_key) WHERE source_blocker_key IS NOT NULL'
    );
  }
  if (
    (await knex.schema.hasTable('knowledge_articles_source_blocker_lnk')) &&
    (await knex.schema.hasColumn('knowledge_articles_source_blocker_lnk', 'blocker_id'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS knowledge_articles_source_blocker_lnk_blocker_uq ON knowledge_articles_source_blocker_lnk (blocker_id)'
    );
  }

  // 4. Case-insensitive User email uniqueness at DB level
  if (
    (await knex.schema.hasTable('up_users')) &&
    (await knex.schema.hasColumn('up_users', 'email'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS up_users_email_lower_uq ON up_users (LOWER(email))'
    );
  }

  // 5. TeamPulse 2.0: One company per user (1-to-1 CompanyMembership <-> User)
  if (await knex.schema.hasTable('company_memberships_user_lnk')) {
    if (await knex.schema.hasColumn('company_memberships_user_lnk', 'user_id')) {
      await knex.raw(
        'CREATE UNIQUE INDEX IF NOT EXISTS company_memberships_user_lnk_user_id_uq ON company_memberships_user_lnk (user_id)'
      );
    }
    if (await knex.schema.hasColumn('company_memberships_user_lnk', 'company_membership_id')) {
      await knex.raw(
        'CREATE UNIQUE INDEX IF NOT EXISTS company_memberships_user_lnk_membership_id_uq ON company_memberships_user_lnk (company_membership_id)'
      );
    }
  }

  // 6. TeamPulse 2.0: At most one Primary Owner per company
  if (
    (await knex.schema.hasTable('company_memberships')) &&
    (await knex.schema.hasColumn('company_memberships', 'primary_owner_company_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS company_memberships_primary_owner_key_uq ON company_memberships (primary_owner_company_key) WHERE primary_owner_company_key IS NOT NULL'
    );
  }

  // 7. TeamPulse 2.0: Case-insensitive Company slug uniqueness
  if (
    (await knex.schema.hasTable('companies')) &&
    (await knex.schema.hasColumn('companies', 'slug'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS companies_slug_lower_uq ON companies (LOWER(slug))'
    );
  }

  // 8. TeamPulse 2.0: Invitation token hash uniqueness at DB level
  if (
    (await knex.schema.hasTable('company_invitations')) &&
    (await knex.schema.hasColumn('company_invitations', 'token_hash'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS company_invitations_token_hash_uq ON company_invitations (token_hash)'
    );
  }

  // 9. TeamPulse 2.0 Phase 2: One Subscription per Company
  if (await knex.schema.hasTable('subscriptions_company_lnk')) {
    if (await knex.schema.hasColumn('subscriptions_company_lnk', 'company_id')) {
      await knex.raw(
        'CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_company_lnk_company_id_uq ON subscriptions_company_lnk (company_id)'
      );
    }
  }

  // 10. TeamPulse 2.0 Phase 2: Unique DemoPaymentTransaction ref & idempotency key
  if (await knex.schema.hasTable('demo_payment_transactions')) {
    if (await knex.schema.hasColumn('demo_payment_transactions', 'transaction_ref')) {
      await knex.raw(
        'CREATE UNIQUE INDEX IF NOT EXISTS demo_payment_transactions_ref_uq ON demo_payment_transactions (transaction_ref)'
      );
    }
    if (await knex.schema.hasColumn('demo_payment_transactions', 'idempotency_key')) {
      await knex.raw(
        'CREATE UNIQUE INDEX IF NOT EXISTS demo_payment_transactions_idempotency_uq ON demo_payment_transactions (idempotency_key) WHERE idempotency_key IS NOT NULL'
      );
    }
  }

  // 11. TeamPulse 2.0 Phase 2: At most one PENDING ownership transfer per company
  if (
    (await knex.schema.hasTable('ownership_transfer_requests')) &&
    (await knex.schema.hasColumn('ownership_transfer_requests', 'pending_company_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS ownership_transfers_pending_company_uq ON ownership_transfer_requests (pending_company_key) WHERE pending_company_key IS NOT NULL'
    );
  }

  // 12. TeamPulse 2.0 Phase 3: Unique team name per company (case-insensitive)
  if (
    (await knex.schema.hasTable('teams')) &&
    (await knex.schema.hasColumn('teams', 'name_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS teams_name_key_uq ON teams (name_key)'
    );
  }

  // 13. TeamPulse 2.0 Phase 3: Unique project key per company (case-insensitive)
  if (
    (await knex.schema.hasTable('projects')) &&
    (await knex.schema.hasColumn('projects', 'project_key_unique'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS projects_key_unique_uq ON projects (project_key_unique)'
    );
  }

  // 14. TeamPulse 2.0 Phase 5: One active TaskAssignment per (task, resource)
  if (
    (await knex.schema.hasTable('task_assignments')) &&
    (await knex.schema.hasColumn('task_assignments', 'active_assignment_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS task_assignments_active_key_uq ON task_assignments (active_assignment_key) WHERE active_assignment_key IS NOT NULL'
    );
  }

  // 15. TeamPulse 2.0 Phase 5: At most one Current Focus per (resource, project)
  if (
    (await knex.schema.hasTable('task_assignments')) &&
    (await knex.schema.hasColumn('task_assignments', 'current_focus_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS task_assignments_current_focus_key_uq ON task_assignments (current_focus_key) WHERE current_focus_key IS NOT NULL'
    );
  }

  // 16. TeamPulse 2.0 Phase 5: Prevent duplicate dependencies
  if (
    (await knex.schema.hasTable('dependencies')) &&
    (await knex.schema.hasColumn('dependencies', 'dependency_unique_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS dependencies_unique_key_uq ON dependencies (dependency_unique_key) WHERE dependency_unique_key IS NOT NULL'
    );
  }

  // 17. TeamPulse 2.0 Phase 6: One DailyUpdate per (resource, date, project|GENERAL)
  if (
    (await knex.schema.hasTable('daily_logs')) &&
    (await knex.schema.hasColumn('daily_logs', 'unique_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS daily_logs_unique_key_uq ON daily_logs (unique_key)'
    );
  }

  // 18. TeamPulse 2.0 Phase 6: Case-insensitive KnowledgeArticle slug uniqueness per company
  if (
    (await knex.schema.hasTable('kb_articles')) &&
    (await knex.schema.hasColumn('kb_articles', 'slug_key'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS kb_articles_slug_key_uq ON kb_articles (slug_key)'
    );
  }
}

async function ensureInitialAdmin(strapi: Core.Strapi, roleMap: Map<string, any>) {
  const adminRole = roleMap.get('admin');
  if (!adminRole) return;

  const existingAdminCount = await strapi.db.query(USER_UID).count({
    where: { role: adminRole.id },
  });

  if (existingAdminCount > 0) {
    return;
  }

  const rawEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const displayName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'System Admin';

  if (!rawEmail || !password) {
    strapi.log.warn(
      'No Admin users exist and BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD env vars are not set; skipping initial Admin seed.'
    );
    return;
  }

  const email = rawEmail.toLowerCase();

  const existingByEmail = await strapi.db.query(USER_UID).findOne({
    where: { email },
  });
  if (existingByEmail) {
    return;
  }

  let createdAdmin: any = null;
  try {
    createdAdmin = await strapi.plugin('users-permissions').service('user').add({
      username: email,
      email,
      password,
      confirmed: true,
      blocked: false,
      provider: 'local',
      role: adminRole.id,
    });

    await strapi.documents(TEAM_PROFILE_UID).create({
      data: {
        displayName,
        designation: 'Platform Administrator',
        department: 'Engineering',
        user: createdAdmin.id,
      },
    });

    strapi.log.info(`Seeded initial Admin account (${email})`);
  } catch (err) {
    if (createdAdmin?.id) {
      await strapi.plugin('users-permissions').service('user').remove({ id: createdAdmin.id });
    }
    throw err;
  }
}

export default {
  register() {},

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await ensureRolesAndPermissions(strapi);
    await ensureDatabaseConstraints(strapi);
  },
};
