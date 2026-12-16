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

const ROLE_PERMISSION_ACTIONS: Record<string, string[]> = {
  public: [
    'plugin::users-permissions.auth.callback',
    'plugin::users-permissions.auth.register',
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

  // Enable public self-registration for Developer/Tester roles in users-permissions settings
  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const advanced = ((await pluginStore.get({ key: 'advanced' })) as Record<string, any>) ?? {};
  await pluginStore.set({
    key: 'advanced',
    value: {
      ...advanced,
      allow_register: true,
      email_confirmation: false,
      unique_email: true,
      default_role: 'developer',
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
    const roleMap = await ensureRolesAndPermissions(strapi);
    await ensureDatabaseConstraints(strapi);
    await ensureInitialAdmin(strapi, roleMap);
  },
};
