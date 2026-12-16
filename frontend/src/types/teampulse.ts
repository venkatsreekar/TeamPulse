export type AppRoleName = 'Admin' | 'Team Lead' | 'Developer' | 'Tester';

export const ALL_APP_ROLES: AppRoleName[] = ['Admin', 'Team Lead', 'Developer', 'Tester'];

export interface TeamProfileSummary {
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
    name: AppRoleName;
    type: string | null;
  } | null;
  teamProfile: TeamProfileSummary | null;
}

export type TaskStatus = 'To Do' | 'In Progress' | 'Review' | 'Completed';
export type TaskPriority = 'Low' | 'Medium' | 'High';

export interface TaskActiveBlockerSummary {
  documentId: string;
  title: string;
  severity: BlockerSeverity;
  status: BlockerStatus;
}

export interface TaskItem {
  id: number | null;
  documentId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  estimatedDurationMinutes?: number | null;
  assigneeNote?: string | null;
  assigneeNoteUpdatedAt?: string | null;
  assignee: SanitizedUser | null;
  createdBy: SanitizedUser | null;
  unresolvedBlockerCount?: number;
  activeBlockers?: TaskActiveBlockerSummary[];
  createdAt: string | null;
  updatedAt: string | null;
}

export interface LinkedDailyBlockerSummary {
  documentId: string;
  title: string;
  severity: BlockerSeverity;
  status: BlockerStatus;
}

export interface DailyUpdateSummary {
  id: number | null;
  documentId: string;
  date: string;
  today: string;
  hasBlockers: boolean;
  blockerDetails: string | null;
  linkedBlocker?: LinkedDailyBlockerSummary | null;
  user: SanitizedUser | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export type BlockerSeverity = 'Low' | 'Medium' | 'High';
export type BlockerStatus = 'Open' | 'In Progress' | 'Resolved';

export interface RelatedTaskSummary {
  documentId: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
}

export interface BlockerItem {
  id: number | null;
  documentId: string;
  title: string;
  description: string;
  severity: BlockerSeverity;
  status: BlockerStatus;
  reportedBy: SanitizedUser | null;
  assignedTo: SanitizedUser | null;
  relatedTask?: RelatedTaskSummary | null;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  hasKnowledgeArticle?: boolean;
  knowledgeArticleDocumentId?: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export type KnowledgeCategory = 'Frontend' | 'Backend' | 'Database' | 'DevOps' | 'Other';

export interface LinkedBlockerSummary {
  documentId: string;
  title: string;
  status: BlockerStatus;
  severity: BlockerSeverity;
  resolvedAt: string | null;
}

export interface KnowledgeArticleItem {
  id: number | null;
  documentId: string;
  title: string;
  summary: string;
  content: string;
  sourceUrl: string | null;
  category: KnowledgeCategory;
  author: SanitizedUser | null;
  sourceBlocker: LinkedBlockerSummary | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RecentActivityItem {
  id: string;
  entityType: 'task' | 'daily-update' | 'blocker' | 'knowledge-article';
  documentId: string;
  action: 'created' | 'updated' | 'submitted' | 'resolved';
  title: string;
  actor: SanitizedUser | null;
  timestamp: string;
}

export interface StandupComplianceSummary {
  date: string;
  expectedDevelopers: number;
  submittedTodayCount: number;
  missingDevelopers: SanitizedUser[];
}

export interface DashboardSummary {
  scope: 'team' | 'developer';
  activeTeamMembers?: number;
  standupCompliance?: StandupComplianceSummary;
  taskCounts: {
    total: number;
    toDo: number;
    inProgress: number;
    review: number;
    completed: number;
  };
  blockerCounts: {
    open: number;
    inProgress: number;
    resolved: number;
    unresolved: number;
    total: number;
  };
  recentDailyUpdates: DailyUpdateSummary[];
  recentActivity: RecentActivityItem[];
  activityScopeNote: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  pageCount: number;
  total: number;
}
