import { errors } from '@strapi/utils';
import { ALL_APP_ROLE_NAMES, isAdminOrLead, requireActiveUser } from '../../../utils/roles';
import { sanitizeDailyUpdate, sanitizeUser } from '../../../utils/sanitize';
import { getStandupComplianceToday, USER_SAFE_POPULATE } from '../../../utils/users';
import {
  buildResourceAvailabilitySummary,
  intervalsOverlap,
} from '../../../utils/allocation-capacity';
import {
  addCalendarDays,
  computeTaskScheduleState,
  countTasksByStatus,
  formatDependencyLite,
  formatTaskLite,
  isOverdueTask,
  TASK_SCHEDULE_STATE_LABELS,
} from '../../../utils/dashboard-helpers';
import { getAsiaKolkataDateString } from '../../../utils/date';
import { pruneStaleFocusOnRead } from '../../../utils/dependency-rules';
import {
  isPrimaryOwnerMembership,
  sanitizeCompany,
  sanitizeCompanyMembership,
} from '../../../utils/tenancy';

const { ForbiddenError } = errors;

const USER_UID = 'plugin::users-permissions.user';
const TASK_UID = 'api::task.task';
const DAILY_UPDATE_UID = 'api::daily-update.daily-update';
const BLOCKER_UID = 'api::blocker.blocker';
const KNOWLEDGE_UID = 'api::knowledge-article.knowledge-article';

const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const TEAM_UID = 'api::team.team';
const PROJECT_UID = 'api::project.project';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';
const PROJECT_TASK_UID = 'api::project-task.project-task';
const TASK_ASSIGNMENT_UID = 'api::task-assignment.task-assignment';
const DEPENDENCY_UID = 'api::dependency.dependency';
const DAILY_LOG_UID = 'api::daily-log.daily-log';
const KB_ARTICLE_UID = 'api::kb-article.kb-article';
const SUBSCRIPTION_UID = 'api::subscription.subscription';
const TXN_UID = 'api::demo-payment-transaction.demo-payment-transaction';
const TRANSFER_UID = 'api::ownership-transfer-request.ownership-transfer-request';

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

  async manager(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isOwner = isPrimaryOwnerMembership(actorMembership.membershipType);
    const today = getAsiaKolkataDateString();
    const upcomingDeadlineLimit = addCalendarDays(today, 14);

    ctx.set('Cache-Control', 'no-store, private, max-age=0');

    const [
      memberships,
      teams,
      projects,
      allocations,
      tasks,
      assignments,
      dependencies,
      dailyLogs,
      kbArticles,
      subscription,
      transactions,
      transfers,
    ] = await Promise.all([
      strapi.db.query(MEMBERSHIP_UID).findMany({
        where: { company: { id: company.id } },
        populate: ['user'],
      }),
      strapi.db.query(TEAM_UID).findMany({
        where: { company: { id: company.id } },
        populate: { managers: true, members: true },
      }),
      strapi.db.query(PROJECT_UID).findMany({
        where: { company: { id: company.id } },
        populate: { managers: { populate: ['user'] } },
        orderBy: [{ targetEndDate: 'asc' }, { name: 'asc' }],
      }),
      strapi.db.query(ALLOCATION_UID).findMany({
        where: { company: { id: company.id } },
        populate: {
          resourceMembership: { populate: ['user'] },
          project: true,
        },
        orderBy: { plannedStartDate: 'asc' },
      }),
      strapi.db.query(PROJECT_TASK_UID).findMany({
        where: { company: { id: company.id } },
        populate: { project: true, team: true },
        orderBy: [{ plannedDueDate: 'asc' }, { updatedAt: 'desc' }],
      }),
      strapi.db.query(TASK_ASSIGNMENT_UID).findMany({
        where: {
          company: { id: company.id },
          status: 'ACTIVE',
        },
        populate: {
          task: { populate: ['project'] },
          resourceMembership: { populate: ['user'] },
          projectAllocation: true,
        },
      }),
      strapi.db.query(DEPENDENCY_UID).findMany({
        where: { company: { id: company.id } },
        populate: {
          project: true,
          dependentTask: true,
          predecessorTask: true,
        },
        orderBy: { updatedAt: 'desc' },
      }),
      strapi.db.query(DAILY_LOG_UID).findMany({
        where: { company: { id: company.id } },
        populate: {
          resourceMembership: { populate: ['user'] },
          project: true,
        },
        orderBy: [{ updateDate: 'desc' }, { updatedAt: 'desc' }],
        limit: 50,
      }),
      strapi.db.query(KB_ARTICLE_UID).findMany({
        where: {
          company: { id: company.id },
          status: 'PUBLISHED',
        },
        populate: {
          project: true,
          authorMembership: { populate: ['user'] },
        },
        orderBy: [{ articlePublishedAt: 'desc' }, { updatedAt: 'desc' }],
        limit: 8,
      }),
      isOwner
        ? strapi.db.query(SUBSCRIPTION_UID).findOne({
            where: { company: { id: company.id } },
          })
        : Promise.resolve(null),
      isOwner
        ? strapi.db.query(TXN_UID).findMany({
            where: { company: { id: company.id } },
            orderBy: { attemptedAt: 'desc' },
            limit: 5,
          })
        : Promise.resolve([]),
      isOwner
        ? strapi.db.query(TRANSFER_UID).findMany({
            where: { company: { id: company.id }, status: 'PENDING' },
            populate: {
              fromMembership: { populate: ['user'] },
              toMembership: { populate: ['user'] },
            },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    await pruneStaleFocusOnRead(strapi, assignments as any[]);

    // Strict scoping for regular MANAGER: only their managed teams, projects, and resources
    const scopedTeams = isOwner
      ? (teams as any[])
      : (teams as any[]).filter(
          (t) =>
            Array.isArray(t.managers) &&
            t.managers.some((m: any) => Number(m.id) === Number(actorMembership.id))
        );
    const scopedProjects = isOwner
      ? (projects as any[])
      : (projects as any[]).filter(
          (p) =>
            Array.isArray(p.managers) &&
            p.managers.some((m: any) => Number(m.id) === Number(actorMembership.id))
        );
    const allowedProjectIds = new Set(scopedProjects.map((p) => Number(p.id)));
    const scopedAllocations = isOwner
      ? (allocations as any[])
      : (allocations as any[]).filter((a) => a.project && allowedProjectIds.has(Number(a.project.id)));

    const allowedResourceIds = new Set<number>();
    if (!isOwner) {
      for (const t of scopedTeams) {
        if (Array.isArray(t.members)) {
          for (const m of t.members) allowedResourceIds.add(Number(m.id));
        }
      }
      for (const a of scopedAllocations) {
        if (a.resourceMembership?.id) allowedResourceIds.add(Number(a.resourceMembership.id));
      }
    }

    const scopedMemberships = isOwner
      ? (memberships as any[])
      : (memberships as any[]).filter(
          (m) =>
            Number(m.id) === Number(actorMembership.id) || allowedResourceIds.has(Number(m.id))
        );
    const scopedTasks = isOwner
      ? (tasks as any[])
      : (tasks as any[]).filter((t) => t.project && allowedProjectIds.has(Number(t.project.id)));
    const scopedAssignments = isOwner
      ? (assignments as any[])
      : (assignments as any[]).filter((a) => a.task?.project && allowedProjectIds.has(Number(a.task.project.id)));
    const scopedDependencies = isOwner
      ? (dependencies as any[])
      : (dependencies as any[]).filter((d) => d.project && allowedProjectIds.has(Number(d.project.id)));
    const scopedDailyLogs = isOwner
      ? (dailyLogs as any[])
      : (dailyLogs as any[]).filter(
          (dl) =>
            (dl.project && allowedProjectIds.has(Number(dl.project.id))) ||
            (!dl.project && dl.resourceMembership?.id && allowedResourceIds.has(Number(dl.resourceMembership.id)))
        );

    // Membership counts
    const activeTeamCount = scopedTeams.filter((t) => t.status === 'ACTIVE').length;
    const activeResourceMemberships = scopedMemberships.filter(
      (m) => m.membershipType === 'RESOURCE' && m.status === 'ACTIVE'
    );
    const inactiveResourceMemberships = scopedMemberships.filter(
      (m) => m.membershipType === 'RESOURCE' && m.status !== 'ACTIVE'
    );
    const activeManagerCount = isOwner
      ? (memberships as any[]).filter(
          (m) =>
            (m.membershipType === 'MANAGER' || m.membershipType === 'PRIMARY_OWNER') &&
            m.status === 'ACTIVE'
        ).length
      : 1;

    // Tasks & Dependencies aggregation
    const allTasks = scopedTasks;
    const tasksByStatus = countTasksByStatus(allTasks);
    const activeTaskCount =
      tasksByStatus.TODO + tasksByStatus.IN_PROGRESS + tasksByStatus.IN_REVIEW;
    const overdueTasks = allTasks.filter((t) => isOverdueTask(t, today));

    const allDeps = scopedDependencies;
    const unresolvedDeps = allDeps.filter((d) => d.status !== 'COMPLETED');
    const criticalDeps = unresolvedDeps.filter((d) => d.status === 'CRITICAL');
    const delayedDeps = unresolvedDeps.filter((d) => d.status === 'DELAYED');

    const blockedTaskMap = new Map<string, any>();
    for (const dep of unresolvedDeps) {
      const dt = dep.dependentTask;
      if (dt && dt.status !== 'COMPLETED' && dt.status !== 'CANCELLED') {
        blockedTaskMap.set(dt.documentId, {
          ...formatTaskLite(
            allTasks.find((t) => t.documentId === dt.documentId) ?? dt,
            today
          ),
          blockingDependency: formatDependencyLite(dep),
        });
      }
    }
    const blockedTasks = Array.from(blockedTaskMap.values());

    // Index tasks & deps by project ID (avoids N+1 lookups)
    const tasksByProjectId = new Map<number, any[]>();
    for (const t of allTasks) {
      const pid = Number(t.project?.id);
      if (!pid) continue;
      const list = tasksByProjectId.get(pid) ?? [];
      list.push(t);
      tasksByProjectId.set(pid, list);
    }

    const unresolvedDepsByProjectId = new Map<number, any[]>();
    for (const d of unresolvedDeps) {
      const pid = Number(d.project?.id);
      if (!pid) continue;
      const list = unresolvedDepsByProjectId.get(pid) ?? [];
      list.push(d);
      unresolvedDepsByProjectId.set(pid, list);
    }

    const projectsByStatus = {
      PLANNING: 0,
      ACTIVE: 0,
      ON_HOLD: 0,
      COMPLETED: 0,
      ARCHIVED: 0,
    };
    const projectItems = scopedProjects.map((p) => {
      const st = String(p.status ?? 'PLANNING');
      if (st in projectsByStatus) {
        projectsByStatus[st as keyof typeof projectsByStatus] += 1;
      }
      const pTasks = tasksByProjectId.get(Number(p.id)) ?? [];
      const nonCancelled = pTasks.filter((t) => t.status !== 'CANCELLED');
      const completedCount = nonCancelled.filter((t) => t.status === 'COMPLETED').length;
      const blockedCount = nonCancelled.filter((t) => t.status === 'BLOCKED').length;
      const overdueCount = pTasks.filter((t) => isOverdueTask(t, today)).length;
      const pStates = nonCancelled.map((t) => computeTaskScheduleState(t, today));
      const completedOnTimeCount = pStates.filter((s) => s === 'COMPLETED_ON_TIME').length;
      const completedLateCount = pStates.filter((s) => s === 'COMPLETED_LATE').length;
      const completedDateUnavailableCount = pStates.filter(
        (s) => s === 'COMPLETED_DATE_UNAVAILABLE'
      ).length;
      const pDeps = unresolvedDepsByProjectId.get(Number(p.id)) ?? [];

      return {
        documentId: p.documentId,
        name: p.name,
        projectKey: p.projectKey,
        status: p.status,
        priority: p.priority,
        plannedStartDate: p.plannedStartDate ?? null,
        targetEndDate: p.targetEndDate ?? null,
        completedTaskCount: completedCount,
        totalTaskCount: nonCancelled.length,
        blockedTaskCount: blockedCount,
        completedOnTimeCount,
        completedLateCount,
        completedDateUnavailableCount,
        overdueTaskCount: overdueCount,
        outstandingDependencyCount: pDeps.length,
        managers: Array.isArray(p.managers)
          ? p.managers.map(sanitizeCompanyMembership)
          : [],
      };
    });

    const upcomingDeadlines = projectItems.filter(
      (p) =>
        (p.status === 'PLANNING' || p.status === 'ACTIVE' || p.status === 'ON_HOLD') &&
        p.targetEndDate &&
        p.targetEndDate >= today &&
        p.targetEndDate <= upcomingDeadlineLimit
    );

    const affectedProjectMap = new Map<
      string,
      { documentId: string; name: string; projectKey: string; reasons: string[] }
    >();
    for (const p of projectItems) {
      const reasons: string[] = [];
      if (p.overdueTaskCount > 0) reasons.push(`${p.overdueTaskCount} overdue task(s)`);
      const pDeps = allDeps.filter(
        (d) =>
          d.project?.documentId === p.documentId &&
          (d.status === 'CRITICAL' || d.status === 'DELAYED')
      );
      if (pDeps.length > 0) reasons.push(`${pDeps.length} critical/delayed dependency(ies)`);
      if (reasons.length > 0) {
        affectedProjectMap.set(p.documentId, {
          documentId: p.documentId,
          name: p.name,
          projectKey: p.projectKey,
          reasons,
        });
      }
    }

    // Group allocations by resource membership id
    const allocsByResourceId = new Map<number, any[]>();
    for (const a of scopedAllocations) {
      const rid = Number(a.resourceMembership?.id);
      if (!rid) continue;
      const list = allocsByResourceId.get(rid) ?? [];
      list.push(a);
      allocsByResourceId.set(rid, list);
    }

    // Current Work entries (matching /task-assignments/current-work semantics)
    const activeAllocs = scopedAllocations.filter((a) =>
      ['ACTIVE', 'PLANNED', 'ON_HOLD'].includes(a.status)
    );
    const currentWorkItems = activeAllocs.map((alloc) => {
      const rId = Number(alloc.resourceMembership?.id);
      const pId = Number(alloc.project?.id);
      const matchingAssigns = scopedAssignments.filter(
        (a) => Number(a.resourceMembership?.id) === rId && Number(a.task?.project?.id) === pId
      );
      const focusAssign = matchingAssigns.find((a) => Boolean(a.isCurrentFocus)) ?? null;
      const otherAssigns = matchingAssigns.filter(
        (a) => !focusAssign || Number(a.id) !== Number(focusAssign.id)
      );
      const timestamps = matchingAssigns
        .map((a) => a.task?.updatedAt || a.focusChangedAt || a.assignedAt)
        .filter(Boolean)
        .sort();

      return {
        resource: sanitizeCompanyMembership(alloc.resourceMembership),
        project: alloc.project
          ? {
              documentId: alloc.project.documentId,
              name: alloc.project.name,
              projectKey: alloc.project.projectKey,
              status: alloc.project.status,
            }
          : null,
        responsibility: alloc.responsibility,
        allocationStatus: alloc.status,
        currentFocusTask: focusAssign
          ? {
              assignmentDocumentId: focusAssign.documentId,
              taskDocumentId: focusAssign.task.documentId,
              title: focusAssign.task.title,
              status: focusAssign.task.status,
              plannedDueDate: focusAssign.task.plannedDueDate ?? null,
              scheduleState: computeTaskScheduleState(focusAssign.task, today),
              scheduleStateLabel:
                TASK_SCHEDULE_STATE_LABELS[computeTaskScheduleState(focusAssign.task, today)],
              focusChangedAt: focusAssign.focusChangedAt ?? null,
              updatedAt: focusAssign.task.updatedAt ?? null,
            }
          : null,
        otherAssignedTasks: otherAssigns.map((a) => ({
          assignmentDocumentId: a.documentId,
          taskDocumentId: a.task.documentId,
          title: a.task.title,
          status: a.task.status,
          plannedDueDate: a.task.plannedDueDate ?? null,
          scheduleState: computeTaskScheduleState(a.task, today),
          scheduleStateLabel:
            TASK_SCHEDULE_STATE_LABELS[computeTaskScheduleState(a.task, today)],
          updatedAt: a.task.updatedAt ?? null,
        })),
        lastActivityAt: timestamps.length > 0 ? timestamps[timestamps.length - 1] : null,
      };
    });

    // Resource assignment overview (no percentage/capacity math)
    let resourcesWithActiveAllocations = 0;

    const resourceItems = activeResourceMemberships.map((m) => {
      const rAllocs = allocsByResourceId.get(Number(m.id)) ?? [];
      const availability = buildResourceAvailabilitySummary(rAllocs);
      if (availability.currentAllocationsCount > 0) resourcesWithActiveAllocations += 1;

      const currentProjects = rAllocs
        .filter(
          (a) =>
            ['ACTIVE', 'PLANNED', 'ON_HOLD'].includes(a.status) &&
            intervalsOverlap(a.plannedStartDate, a.plannedEndDate, today, today)
        )
        .map((a) => ({
          projectDocumentId: a.project?.documentId ?? null,
          projectName: a.project?.name ?? 'Project',
          projectKey: a.project?.projectKey ?? '',
          responsibility: a.responsibility,
          status: a.status,
        }));

      const currentTasksByProject = currentWorkItems
        .filter((cw) => cw.resource?.documentId === m.documentId)
        .map((cw) => ({
          projectDocumentId: cw.project?.documentId ?? null,
          projectName: cw.project?.name ?? 'Project',
          projectKey: cw.project?.projectKey ?? '',
          currentFocusTask: cw.currentFocusTask,
        }));

      return {
        membership: sanitizeCompanyMembership(m),
        activeProjectsCount: currentProjects.length,
        currentProjects,
        currentTasksByProject,
      };
    });

    const inactiveWithUnresolvedAllocations = inactiveResourceMemberships
      .map((m) => {
        const unresolved = (allocsByResourceId.get(Number(m.id)) ?? []).filter((a) =>
          ['ACTIVE', 'PLANNED', 'ON_HOLD'].includes(a.status)
        );
        if (unresolved.length === 0) return null;
        return {
          membership: sanitizeCompanyMembership(m),
          unresolvedAllocationCount: unresolved.length,
        };
      })
      .filter(Boolean);

    // Daily updates & KB previews
    const allLogs = scopedDailyLogs;
    const submittedTodayCount = allLogs.filter(
      (l) => l.status === 'SUBMITTED' && l.updateDate === today
    ).length;

    const recentUpdates = allLogs.slice(0, 8).map((l) => ({
      documentId: l.documentId,
      updateDate: l.updateDate,
      status: l.status,
      submittedAt: l.submittedAt ?? null,
      isGeneral: !l.project,
      completedWork: l.completedWork ?? '',
      plannedWork: l.plannedWork ?? '',
      resourceMembership: l.resourceMembership
        ? sanitizeCompanyMembership(l.resourceMembership)
        : null,
      project: l.project
        ? {
            documentId: l.project.documentId,
            name: l.project.name,
            projectKey: l.project.projectKey,
          }
        : null,
    }));

    const recentPublishedArticles = (kbArticles as any[]).map((a) => ({
      documentId: a.documentId,
      title: a.title,
      slug: a.slug,
      summary: a.summary ?? null,
      category: a.category,
      tags: Array.isArray(a.tags) ? a.tags : [],
      articlePublishedAt: a.articlePublishedAt ?? null,
      project: a.project
        ? {
            documentId: a.project.documentId,
            name: a.project.name,
            projectKey: a.project.projectKey,
          }
        : null,
      authorMembership: a.authorMembership
        ? sanitizeCompanyMembership(a.authorMembership)
        : null,
    }));

    const ownerSection = isOwner
      ? {
          subscription: subscription
            ? {
                documentId: subscription.documentId,
                planCode: subscription.planCode,
                planName: subscription.planName,
                billingCycle: subscription.billingCycle,
                status: subscription.status,
                startDate: subscription.startDate ?? null,
                expiryDate: subscription.expiryDate ?? null,
              }
            : null,
          recentTransactions: (transactions as any[]).map((txn) => ({
            documentId: txn.documentId,
            transactionRef: txn.transactionRef,
            status: txn.status,
            amount: Number(txn.amount ?? 0),
            currency: txn.currency ?? 'INR',
            attemptedAt: txn.attemptedAt ?? null,
          })),
          pendingOwnershipTransfers: (transfers as any[]).map((tr) => ({
            documentId: tr.documentId,
            status: tr.status,
            expiresAt: tr.expiresAt ?? null,
            fromMembership: tr.fromMembership ? sanitizeCompanyMembership(tr.fromMembership) : null,
            toMembership: tr.toMembership ? sanitizeCompanyMembership(tr.toMembership) : null,
          })),
        }
      : null;

    ctx.body = {
      data: {
        role: actorMembership.membershipType,
        asOfDate: today,
        companyOverview: {
          company: sanitizeCompany(company),
          activeTeamCount,
          activeProjectCount: projectsByStatus.ACTIVE,
          activeResourceCount: activeResourceMemberships.length,
          activeManagerCount,
        },
        ownerSection,
        projectOverview: {
          totalProjects: projectItems.length,
          countsByStatus: projectsByStatus,
          upcomingDeadlines,
          projectsWithOverdueTasks: projectItems.filter((p) => p.overdueTaskCount > 0),
          items: projectItems,
        },
        resourceOverview: {
          totalActiveResources: activeResourceMemberships.length,
          resourcesWithActiveAllocations,
          inactiveWithUnresolvedAllocations,
          items: resourceItems,
        },
        taskDependencyOverview: {
          totalActiveTasks: activeTaskCount,
          tasksByStatus,
          completedTasks: tasksByStatus.COMPLETED,
          overdueTasksCount: overdueTasks.length,
          overdueTasks: overdueTasks.slice(0, 10).map((t) => formatTaskLite(t, today)),
          blockedTasksCount: blockedTasks.length,
          blockedTasks: blockedTasks.slice(0, 10),
          criticalDependenciesCount: criticalDeps.length,
          delayedDependenciesCount: delayedDeps.length,
          dependencies: unresolvedDeps.slice(0, 15).map(formatDependencyLite),
          affectedProjects: Array.from(affectedProjectMap.values()),
        },
        currentWork: currentWorkItems,
        dailyUpdatesOverview: {
          submittedTodayCount,
          recentUpdates,
        },
        knowledgeOverview: {
          recentPublishedArticles,
        },
      },
    };
  },

  async resource(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;

    if (actorMembership.membershipType !== 'RESOURCE') {
      throw new ForbiddenError('Resource dashboard is accessible only to Resource accounts');
    }

    const today = getAsiaKolkataDateString();
    const upcomingTaskLimit = addCalendarDays(today, 7);
    ctx.set('Cache-Control', 'no-store, private, max-age=0');

    const [allocations, assignments, dailyLogs, kbArticles] = await Promise.all([
      strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
        },
        populate: { project: true },
        orderBy: { plannedStartDate: 'asc' },
      }),
      strapi.db.query(TASK_ASSIGNMENT_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          status: { $in: ['ACTIVE', 'COMPLETED'] },
        },
        populate: {
          task: { populate: ['project', 'team'] },
          projectAllocation: true,
        },
      }),
      strapi.db.query(DAILY_LOG_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
        },
        populate: { project: true },
        orderBy: [{ updateDate: 'desc' }, { updatedAt: 'desc' }],
        limit: 20,
      }),
      strapi.db.query(KB_ARTICLE_UID).findMany({
        where: {
          company: { id: company.id },
          status: 'PUBLISHED',
        },
        populate: {
          project: true,
          authorMembership: { populate: ['user'] },
        },
        orderBy: [{ articlePublishedAt: 'desc' }, { updatedAt: 'desc' }],
        limit: 8,
      }),
    ]);

    await pruneStaleFocusOnRead(strapi, assignments as any[]);

    // Only fetch dependencies on projects this Resource is actively allocated to
    const authorizedProjectIds = Array.from(
      new Set(
        (allocations as any[])
          .filter((a) => a.status === 'ACTIVE' && a.project?.id)
          .map((a) => Number(a.project.id))
      )
    );

    const dependencies =
      authorizedProjectIds.length > 0
        ? await strapi.db.query(DEPENDENCY_UID).findMany({
            where: {
              company: { id: company.id },
              project: { id: { $in: authorizedProjectIds } },
            },
            populate: {
              project: true,
              dependentTask: true,
              predecessorTask: true,
            },
            orderBy: { updatedAt: 'desc' },
          })
        : [];

    const allAllocs = allocations as any[];
    const availability = buildResourceAvailabilitySummary(allAllocs);

    // Allocations categorization
    const currentAllocations = allAllocs
      .filter(
        (a) =>
          ['ACTIVE', 'PLANNED', 'ON_HOLD'].includes(a.status) &&
          intervalsOverlap(a.plannedStartDate, a.plannedEndDate, today, today)
      )
      .map((a) => ({
        documentId: a.documentId,
        responsibility: a.responsibility,
        status: a.status,
        plannedStartDate: a.plannedStartDate,
        plannedEndDate: a.plannedEndDate,
        project: a.project
          ? {
              documentId: a.project.documentId,
              name: a.project.name,
              projectKey: a.project.projectKey,
              status: a.project.status,
            }
          : null,
      }));

    const upcomingAllocations = allAllocs
      .filter(
        (a) =>
          ['ACTIVE', 'PLANNED', 'ON_HOLD'].includes(a.status) && a.plannedStartDate > today
      )
      .map((a) => ({
        documentId: a.documentId,
        responsibility: a.responsibility,
        status: a.status,
        plannedStartDate: a.plannedStartDate,
        plannedEndDate: a.plannedEndDate,
        project: a.project
          ? {
              documentId: a.project.documentId,
              name: a.project.name,
              projectKey: a.project.projectKey,
              status: a.project.status,
            }
          : null,
      }));

    const historicalAllocations = allAllocs
      .filter(
        (a) =>
          a.status === 'COMPLETED' ||
          a.status === 'CANCELLED' ||
          (['ACTIVE', 'PLANNED', 'ON_HOLD'].includes(a.status) && a.plannedEndDate < today)
      )
      .map((a) => ({
        documentId: a.documentId,
        responsibility: a.responsibility,
        status: a.status,
        plannedStartDate: a.plannedStartDate,
        plannedEndDate: a.plannedEndDate,
        project: a.project
          ? {
              documentId: a.project.documentId,
              name: a.project.name,
              projectKey: a.project.projectKey,
              status: a.project.status,
            }
          : null,
      }));

    // Deduplicate assigned tasks
    const taskMap = new Map<string, any>();
    for (const assign of assignments as any[]) {
      if (assign.task?.documentId) {
        taskMap.set(assign.task.documentId, assign.task);
      }
    }
    const assignedTaskList = Array.from(taskMap.values()).map((t) => formatTaskLite(t, today));
    const activeAssignedTasks = assignedTaskList.filter(
      (t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED'
    );
    const inProgressTasks = assignedTaskList.filter((t) => t.status === 'IN_PROGRESS');
    const inReviewTasks = assignedTaskList.filter((t) => t.status === 'IN_REVIEW');
    const completedTasks = assignedTaskList.filter((t) => t.status === 'COMPLETED');
    const overdueTasks = activeAssignedTasks.filter((t) => t.isOverdue);
    const upcomingDueTasks = activeAssignedTasks.filter(
      (t) => t.plannedDueDate && t.plannedDueDate >= today && t.plannedDueDate <= upcomingTaskLimit
    );

    // My Current Work per allocated project (active/planned/on-hold)
    const activeAllocRows = allAllocs.filter((a) =>
      ['ACTIVE', 'PLANNED', 'ON_HOLD'].includes(a.status)
    );
    const myCurrentWork = activeAllocRows.map((alloc) => {
      const pid = Number(alloc.project?.id);
      const matchingAssigns = (assignments as any[]).filter(
        (a) => a.status === 'ACTIVE' && Number(a.task?.project?.id) === pid
      );
      const focusAssign = matchingAssigns.find((a) => Boolean(a.isCurrentFocus)) ?? null;

      return {
        allocationDocumentId: alloc.documentId,
        allocationStatus: alloc.status,
        responsibility: alloc.responsibility,
        plannedStartDate: alloc.plannedStartDate,
        plannedEndDate: alloc.plannedEndDate,
        project: alloc.project
          ? {
              documentId: alloc.project.documentId,
              name: alloc.project.name,
              projectKey: alloc.project.projectKey,
              status: alloc.project.status,
            }
          : null,
        currentFocusTask: focusAssign
          ? {
              assignmentDocumentId: focusAssign.documentId,
              taskDocumentId: focusAssign.task.documentId,
              title: focusAssign.task.title,
              status: focusAssign.task.status,
              plannedDueDate: focusAssign.task.plannedDueDate ?? null,
              scheduleState: computeTaskScheduleState(focusAssign.task, today),
              scheduleStateLabel:
                TASK_SCHEDULE_STATE_LABELS[computeTaskScheduleState(focusAssign.task, today)],
              focusChangedAt: focusAssign.focusChangedAt ?? null,
              updatedAt: focusAssign.task.updatedAt ?? null,
            }
          : null,
        assignedTasksCount: matchingAssigns.length,
      };
    });

    // Dependencies affecting my assigned tasks or authorized projects
    const myTaskDocIds = new Set(assignedTaskList.map((t) => t.documentId));
    const allProjectDeps = (dependencies as any[]).map(formatDependencyLite);
    const unresolvedRelevantDeps = allProjectDeps.filter(
      (d) =>
        d.isHoldingUpWork &&
        ((d.dependentTask && myTaskDocIds.has(d.dependentTask.documentId)) ||
          d.status === 'CRITICAL' ||
          d.status === 'DELAYED')
    );

    // My Daily Updates summary
    const myLogs = (dailyLogs as any[]).map((l) => ({
      documentId: l.documentId,
      updateDate: l.updateDate,
      status: l.status,
      submittedAt: l.submittedAt ?? null,
      isGeneral: !l.project,
      completedWork: l.completedWork ?? '',
      plannedWork: l.plannedWork ?? '',
      project: l.project
        ? {
            documentId: l.project.documentId,
            name: l.project.name,
            projectKey: l.project.projectKey,
          }
        : null,
    }));

    const todayGeneralUpdate = myLogs.find((l) => l.updateDate === today && l.isGeneral) ?? null;
    const todayProjectUpdates = myLogs.filter((l) => l.updateDate === today && !l.isGeneral);

    ctx.body = {
      data: {
        role: actorMembership.membershipType,
        asOfDate: today,
        company: sanitizeCompany(company),
        membership: sanitizeCompanyMembership(actorMembership),
        personalOverview: {
          activeAllocationCount: availability.currentAllocationsCount,
          activeProjectsCount: availability.activeProjectsCount,
          activeAssignedTaskCount: activeAssignedTasks.length,
          inProgressTaskCount: inProgressTasks.length,
          blockedTaskCount: activeAssignedTasks.filter((t) => t.status === 'BLOCKED').length,
          completedTaskCount: completedTasks.length,
          completedOnTimeCount: completedTasks.filter((t) => t.scheduleState === 'COMPLETED_ON_TIME').length,
          completedLateCount: completedTasks.filter((t) => t.scheduleState === 'COMPLETED_LATE').length,
          completedDateUnavailableCount: completedTasks.filter((t) => t.scheduleState === 'COMPLETED_DATE_UNAVAILABLE').length,
          overdueTaskCount: overdueTasks.length,
        },
        myCurrentWork,
        myTasks: {
          assignedTasks: activeAssignedTasks,
          inProgressTasks,
          inReviewTasks,
          completedTasks,
          upcomingDueTasks,
          overdueTasks,
        },
        myAllocations: {
          currentAllocations,
          upcomingAllocations,
          historicalAllocations,
          summary: availability,
        },
        myDailyUpdates: {
          todayGeneralUpdate,
          todayProjectUpdates,
          recentUpdates: myLogs.slice(0, 8),
        },
        dependenciesAffectingWork: unresolvedRelevantDeps,
        knowledgeBase: {
          recentPublishedArticles: (kbArticles as any[]).map((a) => ({
            documentId: a.documentId,
            title: a.title,
            slug: a.slug,
            summary: a.summary ?? null,
            category: a.category,
            tags: Array.isArray(a.tags) ? a.tags : [],
            articlePublishedAt: a.articlePublishedAt ?? null,
            project: a.project
              ? {
                  documentId: a.project.documentId,
                  name: a.project.name,
                  projectKey: a.project.projectKey,
                }
              : null,
            authorMembership: a.authorMembership
              ? sanitizeCompanyMembership(a.authorMembership)
              : null,
          })),
        },
      },
    };
  },
};
