import { ALL_APP_ROLE_NAMES, isAdminOrLead, requireActiveUser } from '../../../utils/roles';
import { sanitizeDailyUpdate, sanitizeUser } from '../../../utils/sanitize';
import { getStandupComplianceToday, USER_SAFE_POPULATE } from '../../../utils/users';

const USER_UID = 'plugin::users-permissions.user';
const TASK_UID = 'api::task.task';
const DAILY_UPDATE_UID = 'api::daily-update.daily-update';
const BLOCKER_UID = 'api::blocker.blocker';
const KNOWLEDGE_UID = 'api::knowledge-article.knowledge-article';

interface RecentActivityItem {
  id: string;
  entityType: 'task' | 'daily-update' | 'blocker' | 'knowledge-article';
  documentId: string;
  action: 'created' | 'updated' | 'submitted' | 'resolved';
  title: string;
  actor: ReturnType<typeof sanitizeUser>;
  timestamp: string;
}

function buildTaskActivity(task: any): RecentActivityItem {
  const createdMs = task.createdAt ? new Date(task.createdAt).getTime() : 0;
  const updatedMs = task.updatedAt ? new Date(task.updatedAt).getTime() : createdMs;
  const isUpdated = updatedMs - createdMs > 1000;

  return {
    id: `task:${task.documentId}`,
    entityType: 'task',
    documentId: task.documentId,
    action: isUpdated ? 'updated' : 'created',
    title: `${task.title} (${task.status})`,
    actor: sanitizeUser(isUpdated ? task.assignee ?? task.createdByUser : task.createdByUser),
    timestamp: (isUpdated ? task.updatedAt : task.createdAt) ?? new Date().toISOString(),
  };
}

function buildDailyUpdateActivity(update: any): RecentActivityItem {
  const createdMs = update.createdAt ? new Date(update.createdAt).getTime() : 0;
  const updatedMs = update.updatedAt ? new Date(update.updatedAt).getTime() : createdMs;
  const isUpdated = updatedMs - createdMs > 1000;

  return {
    id: `daily-update:${update.documentId}`,
    entityType: 'daily-update',
    documentId: update.documentId,
    action: isUpdated ? 'updated' : 'submitted',
    title: `Daily update for ${update.date}`,
    actor: sanitizeUser(update.user),
    timestamp: (isUpdated ? update.updatedAt : update.createdAt) ?? new Date().toISOString(),
  };
}

function buildBlockerActivity(blocker: any): RecentActivityItem {
  const createdMs = blocker.createdAt ? new Date(blocker.createdAt).getTime() : 0;
  const updatedMs = blocker.updatedAt ? new Date(blocker.updatedAt).getTime() : createdMs;

  let action: RecentActivityItem['action'] = 'created';
  let timestamp = blocker.createdAt;
  let actor = blocker.reportedBy;

  if (blocker.status === 'Resolved' && blocker.resolvedAt) {
    action = 'resolved';
    timestamp = blocker.resolvedAt;
    actor = blocker.assignedTo ?? blocker.reportedBy;
  } else if (updatedMs - createdMs > 1000) {
    action = 'updated';
    timestamp = blocker.updatedAt;
    actor = blocker.assignedTo ?? blocker.reportedBy;
  }

  return {
    id: `blocker:${blocker.documentId}`,
    entityType: 'blocker',
    documentId: blocker.documentId,
    action,
    title: `${blocker.title} (${blocker.status})`,
    actor: sanitizeUser(actor),
    timestamp: timestamp ?? new Date().toISOString(),
  };
}

function buildKnowledgeActivity(article: any): RecentActivityItem {
  return {
    id: `knowledge-article:${article.documentId}`,
    entityType: 'knowledge-article',
    documentId: article.documentId,
    action: 'created',
    title: `${article.title} (${article.category})`,
    actor: sanitizeUser(article.author),
    timestamp: article.createdAt ?? new Date().toISOString(),
  };
}

export default {
  async summary(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const teamScope = isAdminOrLead(currentUser);

    const taskScopeFilter = teamScope ? {} : { assignee: { id: currentUser.id } };
    const dailyUpdateScopeFilter = teamScope ? {} : { user: { id: currentUser.id } };
    const blockerScopeFilter = teamScope
      ? {}
      : {
          $or: [
            { reportedBy: { id: currentUser.id } },
            { assignedTo: { id: currentUser.id } },
          ],
        };
    const knowledgeScopeFilter = teamScope ? {} : { author: { id: currentUser.id } };

    const countTasksByStatus = (status?: 'To Do' | 'In Progress' | 'Review' | 'Completed') =>
      strapi.documents(TASK_UID).count({
        filters: status ? { ...taskScopeFilter, status } : taskScopeFilter,
      });

    const countBlockersByStatus = (status?: 'Open' | 'In Progress' | 'Resolved') => {
      if (!status) {
        return strapi.documents(BLOCKER_UID).count({ filters: blockerScopeFilter as any });
      }
      const filters = teamScope
        ? { status }
        : { $and: [blockerScopeFilter, { status }] };
      return strapi.documents(BLOCKER_UID).count({ filters: filters as any });
    };

    const [
      activeTeamMembers,
      totalTasks,
      toDoTasks,
      inProgressTasks,
      reviewTasks,
      completedTasks,
      openBlockers,
      inProgressBlockers,
      resolvedBlockers,
      totalBlockers,
      recentDailyUpdates,
      recentTasks,
      recentBlockers,
      recentArticles,
      standupCompliance,
    ] = await Promise.all([
      teamScope
        ? strapi.db.query(USER_UID).count({
            where: {
              blocked: false,
              role: { name: { $in: [...ALL_APP_ROLE_NAMES] } },
            },
          })
        : Promise.resolve(null),
      countTasksByStatus(),
      countTasksByStatus('To Do'),
      countTasksByStatus('In Progress'),
      countTasksByStatus('Review'),
      countTasksByStatus('Completed'),
      countBlockersByStatus('Open'),
      countBlockersByStatus('In Progress'),
      countBlockersByStatus('Resolved'),
      countBlockersByStatus(),
      strapi.documents(DAILY_UPDATE_UID).findMany({
        filters: dailyUpdateScopeFilter,
        populate: {
          user: { populate: USER_SAFE_POPULATE },
          linkedBlocker: { fields: ['documentId', 'title', 'severity', 'status'] },
        },
        sort: [{ date: 'desc' }, { createdAt: 'desc' }],
        limit: 5,
      }),
      strapi.documents(TASK_UID).findMany({
        filters: taskScopeFilter,
        populate: {
          assignee: { populate: USER_SAFE_POPULATE },
          createdByUser: { populate: USER_SAFE_POPULATE },
        },
        sort: [{ updatedAt: 'desc' }],
        limit: 5,
      }),
      strapi.documents(BLOCKER_UID).findMany({
        filters: blockerScopeFilter,
        populate: {
          reportedBy: { populate: USER_SAFE_POPULATE },
          assignedTo: { populate: USER_SAFE_POPULATE },
        },
        sort: [{ updatedAt: 'desc' }],
        limit: 5,
      }),
      strapi.documents(KNOWLEDGE_UID).findMany({
        filters: knowledgeScopeFilter,
        populate: { author: { populate: USER_SAFE_POPULATE } },
        sort: [{ createdAt: 'desc' }],
        limit: 5,
      }),
      teamScope ? getStandupComplianceToday(strapi) : Promise.resolve(null),
    ]);

    const recentActivity = [
      ...recentTasks.map(buildTaskActivity),
      ...recentDailyUpdates.map(buildDailyUpdateActivity),
      ...recentBlockers.map(buildBlockerActivity),
      ...recentArticles.map(buildKnowledgeActivity),
    ]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 10);

    const payload: Record<string, any> = {
      scope: teamScope ? 'team' : 'developer',
      taskCounts: {
        total: totalTasks,
        toDo: toDoTasks,
        inProgress: inProgressTasks,
        review: reviewTasks,
        completed: completedTasks,
      },
      blockerCounts: {
        open: openBlockers,
        inProgress: inProgressBlockers,
        resolved: resolvedBlockers,
        unresolved: openBlockers + inProgressBlockers,
        total: totalBlockers,
      },
      recentDailyUpdates: recentDailyUpdates.map(sanitizeDailyUpdate),
      recentActivity,
      activityScopeNote: teamScope
        ? 'Recent record activity generated from current team records (not a complete audit log).'
        : 'Recent record activity generated from current records relevant to your work (not a complete audit log).',
    };

    if (teamScope) {
      payload.activeTeamMembers = activeTeamMembers;
      payload.standupCompliance = standupCompliance;
    }

    ctx.body = {
      data: payload,
    };
  },
};
