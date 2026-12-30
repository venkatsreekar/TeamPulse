import type { Core } from '@strapi/strapi';

const ROLE_UID = 'plugin::users-permissions.role';
const PERMISSION_UID = 'plugin::users-permissions.permission';

const ROLE_DEFINITIONS = [
  {
    name: 'Manager',
    type: 'manager',
    description: 'Single workspace Manager with full operational and Resource-management permissions',
  },
  {
    name: 'Resource',
    type: 'resource',
    description: 'Company Resource with resource-level workspace permissions',
  },
] as const;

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
  'api::issue-notification.issue-notification.find',
  'api::issue-notification.issue-notification.markRead',
  'api::issue-notification.issue-notification.markAllRead',
];

const V2_RESOURCE_PERMISSION_ACTIONS: string[] = [
  'plugin::users-permissions.auth.callback',
  'plugin::users-permissions.auth.logout',
  'plugin::users-permissions.user.me',
  'api::company.company.current',
  'api::company.company.findOne',
  'api::company-membership.company-membership.find',
  'api::company-membership.company-membership.findOne',
  'api::resource.resource.me',
  'api::project-allocation.project-allocation.find',
  'api::project-allocation.project-allocation.findOne',
  'api::project.project.findOne',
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

  // 9. TeamPulse 2.0 Phase 3: Unique project key per company (case-insensitive)
  if (
    (await knex.schema.hasTable('projects')) &&
    (await knex.schema.hasColumn('projects', 'project_key_unique'))
  ) {
    await knex.raw(
      'CREATE UNIQUE INDEX IF NOT EXISTS projects_key_unique_uq ON projects (project_key_unique)'
    );
  }

  // 10. TeamPulse 2.0 Phase 6: One DailyUpdate per (resource, date, project)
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

export default {
  register() {},

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await ensureRolesAndPermissions(strapi);
    await ensureDatabaseConstraints(strapi);
  },
};
