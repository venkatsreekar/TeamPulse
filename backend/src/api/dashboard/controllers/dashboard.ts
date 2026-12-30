import { errors } from '@strapi/utils';
import { ALL_APP_ROLE_NAMES, isAdminOrLead, requireActiveUser } from '../../../utils/roles';
import { sanitizeDailyUpdate, sanitizeUser } from '../../../utils/sanitize';
import { getStandupComplianceToday, USER_SAFE_POPULATE } from '../../../utils/users';
import { intervalsOverlap } from '../../../utils/allocation-capacity';
import { getAsiaKolkataDateString } from '../../../utils/date';
import { sanitizeCompany, sanitizeCompanyMembership } from '../../../utils/tenancy';

const { ForbiddenError } = errors;

const USER_UID = 'plugin::users-permissions.user';
const TASK_UID = 'api::task.task';
const DAILY_UPDATE_UID = 'api::daily-update.daily-update';
const BLOCKER_UID = 'api::blocker.blocker';
const KNOWLEDGE_UID = 'api::knowledge-article.knowledge-article';

const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const PROJECT_UID = 'api::project.project';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';
const DAILY_LOG_UID = 'api::daily-log.daily-log';
const PROJECT_ISSUE_UID = 'api::project-issue.project-issue';
const KB_ARTICLE_UID = 'api::kb-article.kb-article';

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

function formatKbLite(a: any) {
  return {
    documentId: a.documentId,
    title: String(a.title ?? ''),
    slug: String(a.slug ?? ''),
    summary: a.summary ?? null,
    category: String(a.category ?? 'OTHER'),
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
  };
}

function formatProjectIssueLite(iss: any) {
  const comments = Array.isArray(iss.comments) ? iss.comments : [];
  const sortedComments = [...comments].sort((a: any, b: any) =>
    String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
  );
  const latestManagerReply =
    sortedComments.find(
      (c: any) =>
        !c.isStatusEvent &&
        (c.authorMembership?.membershipType === 'MANAGER' ||
          c.authorMembership?.membershipType === 'PRIMARY_OWNER')
    ) ?? null;
  const latestComment = sortedComments[0] ?? null;

  return {
    documentId: iss.documentId,
    title: String(iss.title ?? ''),
    category: String(iss.category ?? 'OTHER'),
    severity: String(iss.severity ?? 'MEDIUM'),
    status: String(iss.status ?? 'OPEN'),
    resolutionSummary: iss.resolutionSummary ?? null,
    resolvedAt: iss.resolvedAt ?? null,
    project: iss.project
      ? {
          documentId: iss.project.documentId,
          name: iss.project.name,
          projectKey: iss.project.projectKey,
        }
      : null,
    reportedBy: iss.reportedByMembership
      ? sanitizeCompanyMembership(iss.reportedByMembership)
      : null,
    assignedTo: iss.assignedToMembership
      ? sanitizeCompanyMembership(iss.assignedToMembership)
      : null,
    commentsCount: comments.length,
    latestManagerResponse: latestManagerReply
      ? {
          body: String(latestManagerReply.body ?? ''),
          authorName: String(latestManagerReply.authorMembership?.displayName ?? 'Manager'),
          createdAt: latestManagerReply.createdAt ?? null,
        }
      : null,
    latestCommentAt: latestComment?.createdAt ?? null,
    createdAt: iss.createdAt ?? null,
    updatedAt: iss.updatedAt ?? null,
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
    const today = getAsiaKolkataDateString();

    ctx.set('Cache-Control', 'no-store, private, max-age=0');

    const [memberships, projects, allocations, dailyLogs, projectIssues, kbArticles] =
      await Promise.all([
        strapi.db.query(MEMBERSHIP_UID).findMany({
          where: { company: { id: company.id } },
          populate: { user: true },
        }),
        strapi.db.query(PROJECT_UID).findMany({
          where: { company: { id: company.id } },
          orderBy: [{ updatedAt: 'desc' }, { name: 'asc' }],
        }),
        strapi.db.query(ALLOCATION_UID).findMany({
          where: { company: { id: company.id } },
          populate: {
            resourceMembership: { populate: { user: true } },
            project: true,
          },
          orderBy: [{ createdAt: 'desc' }],
        }),
        strapi.db.query(DAILY_LOG_UID).findMany({
          where: { company: { id: company.id } },
          populate: {
            resourceMembership: { populate: { user: true } },
            project: true,
          },
          orderBy: [{ updateDate: 'desc' }, { updatedAt: 'desc' }],
          limit: 100,
        }),
        strapi.db.query(PROJECT_ISSUE_UID).findMany({
          where: { company: { id: company.id } },
          populate: {
            project: true,
            reportedByMembership: { populate: { user: true } },
            assignedToMembership: { populate: { user: true } },
            resolvedByMembership: { populate: { user: true } },
            comments: {
              populate: {
                authorMembership: { populate: { user: true } },
              },
              orderBy: [{ createdAt: 'desc' }],
            },
          },
          orderBy: [{ updatedAt: 'desc' }],
          limit: 100,
        }),
        strapi.db.query(KB_ARTICLE_UID).findMany({
          where: { company: { id: company.id }, status: 'PUBLISHED' },
          populate: {
            project: true,
            authorMembership: { populate: { user: true } },
          },
          orderBy: [{ articlePublishedAt: 'desc' }, { updatedAt: 'desc' }],
          limit: 6,
        }),
      ]);

    const resourceMemberships = (memberships as any[]).filter(
      (m) => m.membershipType === 'RESOURCE'
    );
    const activeResourcesCount = resourceMemberships.filter((m) => m.status === 'ACTIVE').length;
    const inactiveResourcesCount = resourceMemberships.filter((m) => m.status !== 'ACTIVE').length;

    const projectStatusCounts = {
      PLANNING: 0,
      ACTIVE: 0,
      ON_HOLD: 0,
      COMPLETED: 0,
      ARCHIVED: 0,
    };
    for (const p of projects as any[]) {
      const s = String(p.status ?? 'PLANNING') as keyof typeof projectStatusCounts;
      if (s in projectStatusCounts) projectStatusCounts[s] += 1;
    }

    // Build per-project counts from batched data
    const assignedResourceCountByProject = new Map<number, Set<number>>();
    for (const alloc of allocations as any[]) {
      if (
        alloc.status === 'ACTIVE' &&
        alloc.project?.id &&
        alloc.resourceMembership?.id &&
        alloc.resourceMembership?.status === 'ACTIVE'
      ) {
        const set = assignedResourceCountByProject.get(Number(alloc.project.id)) ?? new Set<number>();
        set.add(Number(alloc.resourceMembership.id));
        assignedResourceCountByProject.set(Number(alloc.project.id), set);
      }
    }

    const openIssuesByProject = new Map<number, number>();
    const latestActivityByProject = new Map<number, string>();
    const touchProjectActivity = (projectId: number | undefined, ts: string | null | undefined) => {
      if (!projectId || !ts) return;
      const prev = latestActivityByProject.get(projectId);
      if (!prev || ts > prev) latestActivityByProject.set(projectId, ts);
    };

    for (const iss of projectIssues as any[]) {
      const pid = iss.project?.id ? Number(iss.project.id) : undefined;
      if (pid) {
        if (iss.status === 'OPEN' || iss.status === 'ACKNOWLEDGED' || iss.status === 'IN_PROGRESS') {
          openIssuesByProject.set(pid, (openIssuesByProject.get(pid) ?? 0) + 1);
        }
        touchProjectActivity(pid, iss.updatedAt || iss.createdAt);
      }
    }

    for (const log of dailyLogs as any[]) {
      const pid = log.project?.id ? Number(log.project.id) : undefined;
      if (pid) touchProjectActivity(pid, log.submittedAt || log.updatedAt || log.createdAt);
    }

    const projectItems = (projects as any[])
      .filter((p) => p.status !== 'ARCHIVED')
      .map((p) => {
        const pid = Number(p.id);
        return {
          documentId: p.documentId,
          name: String(p.name ?? ''),
          projectKey: String(p.projectKey ?? ''),
          status: String(p.status ?? 'PLANNING'),
          priority: String(p.priority ?? 'MEDIUM'),
          plannedStartDate: p.plannedStartDate ?? null,
          targetEndDate: p.targetEndDate ?? null,
          assignedResourcesCount: assignedResourceCountByProject.get(pid)?.size ?? 0,
          openIssuesCount: openIssuesByProject.get(pid) ?? 0,
          latestActivityAt: latestActivityByProject.get(pid) ?? p.updatedAt ?? p.createdAt ?? null,
        };
      });

    // Daily Updates overview (Asia/Kolkata today)
    const todayLogs = (dailyLogs as any[]).filter(
      (l) => l.updateDate === today && l.status === 'SUBMITTED'
    );
    const submittedTodayGeneralCount = todayLogs.filter((l) => !l.project).length;
    const submittedTodayProjectCount = todayLogs.filter((l) => Boolean(l.project)).length;

    const submittedPairSet = new Set<string>();
    const submittedGeneralResourceSet = new Set<number>();
    for (const l of todayLogs) {
      if (l.project?.id && l.resourceMembership?.id) {
        submittedPairSet.add(`${l.resourceMembership.id}:${l.project.id}`);
      } else if (!l.project && l.resourceMembership?.id) {
        submittedGeneralResourceSet.add(Number(l.resourceMembership.id));
      }
    }

    const draftPairMap = new Map<string, string>();
    const draftGeneralResourceMap = new Map<number, string>();
    for (const l of dailyLogs as any[]) {
      if (l.updateDate === today && l.status === 'DRAFT' && l.project?.id && l.resourceMembership?.id) {
        draftPairMap.set(`${l.resourceMembership.id}:${l.project.id}`, l.documentId);
      } else if (l.updateDate === today && l.status === 'DRAFT' && !l.project && l.resourceMembership?.id) {
        draftGeneralResourceMap.set(Number(l.resourceMembership.id), l.documentId);
      }
    }

    const seenExpected = new Set<string>();
    const missingUpdates: any[] = [];
    for (const alloc of allocations as any[]) {
      const res = alloc.resourceMembership;
      const proj = alloc.project;
      if (!res || !proj) continue;
      if (alloc.status !== 'ACTIVE' || res.status !== 'ACTIVE' || res.membershipType !== 'RESOURCE') {
        continue;
      }
      if (proj.status === 'ARCHIVED') continue;
      if (!intervalsOverlap(today, today, alloc.plannedStartDate, alloc.plannedEndDate)) continue;

      const key = `${res.id}:${proj.id}`;
      if (seenExpected.has(key)) continue;
      seenExpected.add(key);

      if (!submittedPairSet.has(key) && !submittedGeneralResourceSet.has(Number(res.id))) {
        missingUpdates.push({
          resourceMembership: sanitizeCompanyMembership(res),
          project: {
            documentId: proj.documentId,
            name: proj.name,
            projectKey: proj.projectKey,
          },
          updateStatus:
            draftPairMap.has(key) || draftGeneralResourceMap.has(Number(res.id)) ? 'DRAFT' : 'MISSING',
          draftDocumentId:
            draftPairMap.get(key) ?? draftGeneralResourceMap.get(Number(res.id)) ?? null,
        });
      }
    }

    const recentSubmittedUpdates = (dailyLogs as any[])
      .filter((l) => l.status === 'SUBMITTED')
      .slice(0, 6)
      .map((l) => ({
        documentId: l.documentId,
        updateDate: l.updateDate,
        completedWork: String(l.completedWork ?? ''),
        plannedWork: String(l.plannedWork ?? ''),
        issuesOrAssistanceNeeded: l.issuesOrAssistanceNeeded ?? null,
        submittedAt: l.submittedAt ?? null,
        isGeneral: !l.project,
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

    // Project Issues overview
    const formattedIssues = (projectIssues as any[]).map(formatProjectIssueLite);
    const issueCounts = {
      total: formattedIssues.length,
      open: formattedIssues.filter((i) => i.status === 'OPEN').length,
      acknowledged: formattedIssues.filter((i) => i.status === 'ACKNOWLEDGED').length,
      inProgress: formattedIssues.filter((i) => i.status === 'IN_PROGRESS').length,
      resolved: formattedIssues.filter((i) => i.status === 'RESOLVED').length,
      closed: formattedIssues.filter((i) => i.status === 'CLOSED').length,
      highOrCriticalOpen: formattedIssues.filter(
        (i) =>
          (i.severity === 'CRITICAL' || i.severity === 'HIGH') &&
          (i.status === 'OPEN' || i.status === 'ACKNOWLEDGED' || i.status === 'IN_PROGRESS')
      ).length,
    };

    // Real Recent Activity (assignments, submitted updates, issues, comments, resolutions)
    const recentActivity: Array<{
      id: string;
      type: 'ASSIGNMENT' | 'DAILY_UPDATE' | 'ISSUE_REPORTED' | 'ISSUE_COMMENT' | 'ISSUE_RESOLVED';
      timestamp: string;
      actorName: string;
      summary: string;
      href: string;
    }> = [];

    for (const alloc of (allocations as any[]).slice(0, 8)) {
      if (!alloc.createdAt) continue;
      recentActivity.push({
        id: `alloc-${alloc.documentId}`,
        type: 'ASSIGNMENT',
        timestamp: String(alloc.createdAt),
        actorName: String(alloc.resourceMembership?.displayName ?? 'Resource'),
        summary: `Assigned to ${alloc.project?.projectKey ?? 'Project'} (${alloc.responsibility})`,
        href: alloc.project?.documentId ? `/manager/projects/${alloc.project.documentId}` : '/manager/projects',
      });
    }

    for (const l of (dailyLogs as any[]).filter((x) => x.status === 'SUBMITTED').slice(0, 8)) {
      recentActivity.push({
        id: `log-${l.documentId}`,
        type: 'DAILY_UPDATE',
        timestamp: String(l.submittedAt || l.updatedAt || l.createdAt || ''),
        actorName: String(l.resourceMembership?.displayName ?? 'Resource'),
        summary: `Submitted ${l.project ? l.project.projectKey : 'General'} daily update (${l.updateDate})`,
        href: `/manager/daily-updates/${l.documentId}`,
      });
    }

    for (const iss of (projectIssues as any[]).slice(0, 10)) {
      recentActivity.push({
        id: `iss-${iss.documentId}`,
        type: 'ISSUE_REPORTED',
        timestamp: String(iss.createdAt || ''),
        actorName: String(iss.reportedByMembership?.displayName ?? 'Resource'),
        summary: `Reported issue on ${iss.project?.projectKey ?? 'Project'}: ${iss.title}`,
        href: `/manager/issues/${iss.documentId}`,
      });
      if (iss.resolvedAt) {
        recentActivity.push({
          id: `iss-res-${iss.documentId}`,
          type: 'ISSUE_RESOLVED',
          timestamp: String(iss.resolvedAt),
          actorName: String(iss.resolvedByMembership?.displayName ?? 'Manager'),
          summary: `Resolved issue: ${iss.title}`,
          href: `/manager/issues/${iss.documentId}`,
        });
      }
      const comments = Array.isArray(iss.comments) ? iss.comments : [];
      for (const c of comments.slice(0, 3)) {
        if (c.isStatusEvent) continue;
        recentActivity.push({
          id: `iss-c-${c.documentId}`,
          type: 'ISSUE_COMMENT',
          timestamp: String(c.createdAt || ''),
          actorName: String(c.authorMembership?.displayName ?? 'Member'),
          summary: `Commented on "${iss.title}"`,
          href: `/manager/issues/${iss.documentId}`,
        });
      }
    }

    recentActivity.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

    ctx.body = {
      data: {
        asOfDate: today,
        workspaceOverview: {
          company: sanitizeCompany(company),
          activeResourcesCount,
          inactiveResourcesCount,
          activeProjectsCount: projectStatusCounts.ACTIVE,
          completedProjectsCount: projectStatusCounts.COMPLETED,
          onHoldProjectsCount: projectStatusCounts.ON_HOLD,
          planningProjectsCount: projectStatusCounts.PLANNING,
        },
        projectOverview: {
          totalProjects: projectItems.length,
          countsByStatus: projectStatusCounts,
          items: projectItems,
        },
        dailyUpdatesOverview: {
          submittedTodayTotal: todayLogs.length,
          submittedTodayGeneralCount,
          submittedTodayProjectCount,
          expectedProjectUpdatesCount: seenExpected.size,
          missingUpdatesCount: missingUpdates.length,
          missingUpdates,
          recentUpdates: recentSubmittedUpdates,
        },
        projectIssuesOverview: {
          counts: issueCounts,
          recentIssues: formattedIssues.slice(0, 8),
        },
        recentActivity: recentActivity.slice(0, 15),
        knowledgeOverview: {
          recentPublishedArticles: (kbArticles as any[]).map(formatKbLite),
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
    ctx.set('Cache-Control', 'no-store, private, max-age=0');

    const [allocations, dailyLogs, myIssues, kbArticles] = await Promise.all([
      strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
        },
        populate: { project: true },
        orderBy: [{ plannedStartDate: 'asc' }],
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
      strapi.db.query(PROJECT_ISSUE_UID).findMany({
        where: {
          company: { id: company.id },
          reportedByMembership: { id: actorMembership.id },
        },
        populate: {
          project: true,
          assignedToMembership: { populate: { user: true } },
          comments: {
            populate: {
              authorMembership: { populate: { user: true } },
            },
            orderBy: [{ createdAt: 'desc' }],
          },
        },
        orderBy: [{ updatedAt: 'desc' }],
        limit: 25,
      }),
      strapi.db.query(KB_ARTICLE_UID).findMany({
        where: {
          company: { id: company.id },
          status: 'PUBLISHED',
        },
        populate: {
          project: true,
          authorMembership: { populate: { user: true } },
        },
        orderBy: [{ articlePublishedAt: 'desc' }, { updatedAt: 'desc' }],
        limit: 6,
      }),
    ]);

    const formatAlloc = (a: any) => ({
      documentId: a.documentId,
      responsibility: String(a.responsibility ?? ''),
      status: String(a.status ?? 'ACTIVE'),
      plannedStartDate: a.plannedStartDate ?? null,
      plannedEndDate: a.plannedEndDate ?? null,
      actualStartDate: a.actualStartDate ?? null,
      actualEndDate: a.actualEndDate ?? null,
      project: a.project
        ? {
            documentId: a.project.documentId,
            name: String(a.project.name ?? ''),
            projectKey: String(a.project.projectKey ?? ''),
            status: String(a.project.status ?? 'ACTIVE'),
            plannedStartDate: a.project.plannedStartDate ?? null,
            targetEndDate: a.project.targetEndDate ?? null,
          }
        : null,
    });

    const formattedAllocs = (allocations as any[]).map(formatAlloc);
    const activeAssignments = formattedAllocs.filter((a) => a.status === 'ACTIVE');
    const upcomingAssignments = formattedAllocs.filter((a) => a.status === 'PLANNED');
    const completedAssignments = formattedAllocs.filter((a) => a.status === 'COMPLETED');

    const formatLog = (l: any) => ({
      documentId: l.documentId,
      updateDate: l.updateDate,
      completedWork: String(l.completedWork ?? ''),
      plannedWork: String(l.plannedWork ?? ''),
      additionalNotes: l.additionalNotes ?? null,
      issuesOrAssistanceNeeded: l.issuesOrAssistanceNeeded ?? null,
      status: String(l.status ?? 'DRAFT'),
      submittedAt: l.submittedAt ?? null,
      isGeneral: !l.project,
      project: l.project
        ? {
            documentId: l.project.documentId,
            name: l.project.name,
            projectKey: l.project.projectKey,
          }
        : null,
    });

    const formattedLogs = (dailyLogs as any[]).map(formatLog);
    const todayUpdates = formattedLogs.filter((l) => l.updateDate === today);
    const submittedTodayCount = todayUpdates.filter((l) => l.status === 'SUBMITTED').length;

    const formattedIssues = (myIssues as any[]).map(formatProjectIssueLite);
    const openIssuesCount = formattedIssues.filter(
      (i) => i.status === 'OPEN' || i.status === 'ACKNOWLEDGED' || i.status === 'IN_PROGRESS'
    ).length;
    const issuesWithManagerReplyCount = formattedIssues.filter((i) =>
      Boolean(i.latestManagerResponse)
    ).length;

    ctx.body = {
      data: {
        asOfDate: today,
        company: sanitizeCompany(company),
        membership: sanitizeCompanyMembership(actorMembership),
        myOverview: {
          activeProjectsCount: activeAssignments.length,
          upcomingAssignmentsCount: upcomingAssignments.length,
          completedAssignmentsCount: completedAssignments.length,
          submittedUpdatesTodayCount: submittedTodayCount,
          openIssuesCount,
          issuesWithManagerReplyCount,
        },
        myProjects: [...activeAssignments, ...upcomingAssignments],
        todayWork: {
          updates: todayUpdates,
          recentUpdates: formattedLogs.slice(0, 6),
        },
        myIssues: formattedIssues.slice(0, 8),
        knowledgeBase: {
          recentPublishedArticles: (kbArticles as any[]).map(formatKbLite),
        },
      },
    };
  },
};
