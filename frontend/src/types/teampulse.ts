export type AppRoleName = 'Admin' | 'Team Lead' | 'Developer';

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

export interface TaskItem {
  id: number | null;
  documentId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  assignee: SanitizedUser | null;
  createdBy: SanitizedUser | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface DailyUpdateSummary {
  id: number | null;
  documentId: string;
  date: string;
  yesterday: string;
  today: string;
  hasBlockers: boolean;
  blockerDetails: string | null;
  user: SanitizedUser | null;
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

export interface DashboardSummary {
  scope: 'team' | 'developer';
  activeTeamMembers?: number;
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
