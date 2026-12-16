import { AuthUserLike, isAdminOrLead } from './roles';

export interface SanitizedTeamProfile {
  documentId: string | null;
  displayName: string;
  designation: string;
  department: string;
}

export interface SanitizedUser {
  id: number;
  documentId: string | null;
  email: string;
  blocked: boolean;
  role: {
    id: number;
    name: string;
    type: string | null;
  } | null;
  teamProfile: SanitizedTeamProfile | null;
}

export function sanitizeTeamProfile(profile: any): SanitizedTeamProfile | null {
  if (!profile || typeof profile !== 'object') {
    return null;
  }

  return {
    documentId: profile.documentId ?? null,
    displayName: String(profile.displayName ?? ''),
    designation: String(profile.designation ?? ''),
    department: String(profile.department ?? ''),
  };
}

export function sanitizeUser(user: any): SanitizedUser | null {
  if (!user || typeof user !== 'object') {
    return null;
  }

  return {
    id: Number(user.id),
    documentId: user.documentId ?? null,
    email: String(user.email ?? ''),
    blocked: Boolean(user.blocked),
    role: user.role
      ? {
          id: Number(user.role.id),
          name: String(user.role.name ?? ''),
          type: user.role.type ? String(user.role.type) : null,
        }
      : null,
    teamProfile: sanitizeTeamProfile(user.teamProfile),
  };
}

export interface TaskActiveBlockerSummary {
  documentId: string;
  title: string;
  severity: string;
  status: string;
}

export function sanitizeTask(
  task: any,
  extra?: { activeBlockers?: TaskActiveBlockerSummary[] }
) {
  if (!task || typeof task !== 'object') {
    return null;
  }

  const activeBlockers = Array.isArray(extra?.activeBlockers) ? extra.activeBlockers : [];

  return {
    id: task.id ?? null,
    documentId: task.documentId,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate ?? null,
    estimatedDurationMinutes:
      typeof task.estimatedDurationMinutes === 'number' ? task.estimatedDurationMinutes : null,
    assigneeNote: task.assigneeNote ?? null,
    assigneeNoteUpdatedAt: task.assigneeNoteUpdatedAt ?? null,
    assignee: sanitizeUser(task.assignee),
    createdBy: sanitizeUser(task.createdByUser),
    unresolvedBlockerCount: activeBlockers.length,
    activeBlockers,
    createdAt: task.createdAt ?? null,
    updatedAt: task.updatedAt ?? null,
  };
}

export function sanitizeDailyUpdate(update: any) {
  if (!update || typeof update !== 'object') {
    return null;
  }

  return {
    id: update.id ?? null,
    documentId: update.documentId,
    date: update.date,
    today: update.today,
    hasBlockers: Boolean(update.hasBlockers),
    blockerDetails: update.blockerDetails ?? null,
    user: sanitizeUser(update.user),
    linkedBlocker: update.linkedBlocker
      ? {
          documentId: update.linkedBlocker.documentId,
          title: update.linkedBlocker.title,
          severity: update.linkedBlocker.severity,
          status: update.linkedBlocker.status,
        }
      : null,
    createdAt: update.createdAt ?? null,
    updatedAt: update.updatedAt ?? null,
  };
}

export function canViewBlocker(currentUser: AuthUserLike, blocker: any): boolean {
  if (!blocker || typeof blocker !== 'object') {
    return false;
  }
  if (isAdminOrLead(currentUser)) {
    return true;
  }

  const reportedById = blocker.reportedBy?.id ?? blocker.reportedBy;
  const assignedToId = blocker.assignedTo?.id ?? blocker.assignedTo;

  return Number(reportedById) === Number(currentUser.id) || Number(assignedToId) === Number(currentUser.id);
}

export function sanitizeBlocker(
  blocker: any,
  extra?: {
    hasKnowledgeArticle?: boolean;
    knowledgeArticleDocumentId?: string | null;
  }
) {
  if (!blocker || typeof blocker !== 'object') {
    return null;
  }

  const base = {
    id: blocker.id ?? null,
    documentId: blocker.documentId,
    title: blocker.title,
    description: blocker.description,
    severity: blocker.severity,
    status: blocker.status,
    reportedBy: sanitizeUser(blocker.reportedBy),
    assignedTo: sanitizeUser(blocker.assignedTo),
    relatedTask: blocker.relatedTask
      ? {
          documentId: blocker.relatedTask.documentId,
          title: blocker.relatedTask.title,
          status: blocker.relatedTask.status,
          priority: blocker.relatedTask.priority,
        }
      : null,
    resolutionNotes: blocker.resolutionNotes ?? null,
    resolvedAt: blocker.resolvedAt ?? null,
    createdAt: blocker.createdAt ?? null,
    updatedAt: blocker.updatedAt ?? null,
  };

  if (extra && typeof extra.hasKnowledgeArticle === 'boolean') {
    return {
      ...base,
      hasKnowledgeArticle: extra.hasKnowledgeArticle,
      knowledgeArticleDocumentId: extra.hasKnowledgeArticle
        ? (extra.knowledgeArticleDocumentId ?? null)
        : null,
    };
  }

  return base;
}

export function sanitizeKnowledgeArticle(article: any, currentUser: AuthUserLike) {
  if (!article || typeof article !== 'object') {
    return null;
  }

  let sanitizedSourceBlocker: {
    documentId: string;
    title: string;
    status: string;
    severity: string;
    resolvedAt: string | null;
  } | null = null;

  if (article.sourceBlocker && canViewBlocker(currentUser, article.sourceBlocker)) {
    sanitizedSourceBlocker = {
      documentId: article.sourceBlocker.documentId,
      title: article.sourceBlocker.title,
      status: article.sourceBlocker.status,
      severity: article.sourceBlocker.severity,
      resolvedAt: article.sourceBlocker.resolvedAt ?? null,
    };
  }

  return {
    id: article.id ?? null,
    documentId: article.documentId,
    title: article.title,
    summary: article.summary,
    content: article.content,
    sourceUrl: article.sourceUrl ?? null,
    category: article.category,
    author: sanitizeUser(article.author),
    sourceBlocker: sanitizedSourceBlocker,
    createdAt: article.createdAt ?? null,
    updatedAt: article.updatedAt ?? null,
  };
}
