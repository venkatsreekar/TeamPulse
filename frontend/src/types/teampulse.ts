export type AppRoleName =
  | 'Admin'
  | 'Team Lead'
  | 'Developer'
  | 'Tester'
  | 'Primary Owner'
  | 'Manager'
  | 'Resource';

export const ALL_APP_ROLES: AppRoleName[] = ['Admin', 'Team Lead', 'Developer', 'Tester'];

export type MembershipType = 'PRIMARY_OWNER' | 'MANAGER' | 'RESOURCE';
export type MembershipStatus = 'ACTIVE' | 'INACTIVE';
export type CompanyStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'INACTIVE';
export type PlanCode = 'FREE_TRIAL' | 'PRO_DEMO' | 'ENTERPRISE_DEMO';
export type BillingCycle = 'TRIAL_14_DAYS' | 'MONTHLY' | 'YEARLY';
export type SubscriptionStatus = 'PENDING_PAYMENT' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
export type InvitableRole = 'MANAGER' | 'RESOURCE';
export type PortalType = 'manager' | 'resource';

export interface CompanySummary {
  id: number | null;
  documentId: string | null;
  name: string;
  slug: string;
  status: CompanyStatus;
  timezone?: string;
  morningPlanDeadline?: string;
  eodReportDeadline?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface PlanCyclePricing {
  billingCycle: BillingCycle;
  amount: number;
  currency: 'INR';
  durationDays: number;
  label: string;
}

export interface ServerPlanDefinition {
  planCode: PlanCode;
  planName: string;
  description: string;
  requiresCheckout: boolean;
  isDemoOnly: true;
  cycles: PlanCyclePricing[];
}

export interface SubscriptionSummary {
  documentId: string;
  planCode: PlanCode;
  planName: string;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  startDate: string | null;
  expiryDate: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface DemoPaymentTransactionSummary {
  documentId: string;
  transactionRef: string;
  idempotencyKey?: string | null;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  amount: number;
  currency: string;
  provider?: string;
  attemptedAt: string;
  completedAt?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface CompanyMembershipSummary {
  id?: number | null;
  documentId: string;
  membershipType: MembershipType;
  status: MembershipStatus;
  displayName: string;
  designation: string | null;
  department: string | null;
  company?: CompanySummary | null;
  user?: {
    id: number;
    documentId: string | null;
    email: string;
    blocked: boolean;
  } | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CompanyInvitationSummary {
  documentId: string;
  email: string;
  invitedRole: InvitableRole;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  displayName: string | null;
  designation: string | null;
  department: string | null;
  expiresAt: string | null;
  acceptedAt?: string | null;
  company?: CompanySummary | null;
  invitedBy?: {
    id: number;
    documentId: string | null;
    email: string;
  } | null;
  createdAt?: string | null;
}

export interface OwnershipTransferSummary {
  documentId: string;
  status: 'PENDING' | 'ACCEPTED' | 'CANCELLED' | 'EXPIRED' | 'REJECTED';
  expiresAt: string;
  respondedAt?: string | null;
  fromMembership: CompanyMembershipSummary | null;
  toMembership: CompanyMembershipSummary | null;
  createdAt?: string | null;
}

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
    name: AppRoleName | string;
    type: string | null;
  } | null;
  teamProfile?: TeamProfileSummary | null;
  membership?: {
    documentId: string | null;
    membershipType: MembershipType;
    status: MembershipStatus;
    displayName: string;
    designation: string | null;
    department: string | null;
  } | null;
  company?: CompanySummary | null;
}

export type TeamStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export interface ProjectTeamRef {
  documentId: string;
  name: string;
  status: TeamStatus;
}

export interface TeamSummary {
  documentId: string;
  name: string;
  description: string | null;
  status: TeamStatus;
  company: CompanySummary | null;
  members: CompanyMembershipSummary[];
  managers: CompanyMembershipSummary[];
  createdBy: CompanyMembershipSummary | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export type ProjectStatus = 'PLANNING' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';
export type ProjectPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ProjectSummary {
  documentId: string;
  name: string;
  projectKey: string;
  description: string | null;
  status: ProjectStatus;
  priority: ProjectPriority;
  plannedStartDate: string | null;
  targetEndDate: string | null;
  actualStartDate: string | null;
  actualEndDate: string | null;
  company: CompanySummary | null;
  teams: ProjectTeamRef[];
  managers: CompanyMembershipSummary[];
  createdBy: CompanyMembershipSummary | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export type AllocationStatus = 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';

export type TaskScheduleState =
  | 'COMPLETED_ON_TIME'
  | 'COMPLETED_LATE'
  | 'COMPLETED_DATE_UNAVAILABLE'
  | 'COMPLETED'
  | 'OVERDUE'
  | 'DUE_SOON'
  | 'ON_TRACK'
  | 'NO_DEADLINE'
  | 'CANCELLED';

export type TaskIssueCategory =
  | 'TECHNICAL'
  | 'REQUIREMENT'
  | 'DEPENDENCY'
  | 'ENVIRONMENT'
  | 'DEADLINE_RISK'
  | 'OTHER';

export type TaskIssueSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type TaskIssueStatus = 'OPEN' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export interface TaskIssueCommentSummary {
  documentId: string;
  body: string;
  isStatusEvent: boolean;
  previousStatus: string | null;
  nextStatus: string | null;
  author: CompanyMembershipSummary | null;
  createdAt: string | null;
}

export interface TaskIssueSummary {
  documentId: string;
  title: string;
  description: string;
  category: TaskIssueCategory;
  severity: TaskIssueSeverity;
  status: TaskIssueStatus;
  resolutionSummary: string | null;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status?: ProjectStatus;
    managers?: Array<{
      documentId: string;
      displayName: string;
      membershipType: string;
    }>;
  } | null;
  task: {
    documentId: string;
    title: string;
    status: V2TaskStatus;
    plannedDueDate?: string | null;
  } | null;
  reportedBy: CompanyMembershipSummary | null;
  assignedTo: CompanyMembershipSummary | null;
  resolvedBy: CompanyMembershipSummary | null;
  commentsCount: number;
  comments?: TaskIssueCommentSummary[];
  createdAt: string | null;
  updatedAt: string | null;
}

export type ProjectIssueCategory =
  | 'TECHNICAL'
  | 'MISSING_INFO'
  | 'ACCESS'
  | 'EXTERNAL_DEPENDENCY'
  | 'REQUIREMENT_CLARIFICATION'
  | 'OTHER';

export type ProjectIssueSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type ProjectIssueStatus = 'OPEN' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export interface ProjectIssueCommentSummary {
  documentId: string;
  body: string;
  isStatusEvent: boolean;
  previousStatus: string | null;
  nextStatus: string | null;
  author: CompanyMembershipSummary | null;
  createdAt: string | null;
}

export interface ProjectIssueSummary {
  documentId: string;
  title: string;
  description: string;
  category: ProjectIssueCategory;
  severity: ProjectIssueSeverity;
  status: ProjectIssueStatus;
  resolutionSummary: string | null;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status?: ProjectStatus;
  } | null;
  reportedBy: CompanyMembershipSummary | null;
  assignedTo: CompanyMembershipSummary | null;
  resolvedBy: CompanyMembershipSummary | null;
  commentsCount: number;
  latestCommentAt?: string | null;
  comments?: ProjectIssueCommentSummary[];
  createdAt: string | null;
  updatedAt: string | null;
}

export interface MissingDailyUpdateItem {
  resourceMembership: CompanyMembershipSummary;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status: ProjectStatus;
  };
  allocation: {
    documentId: string;
    responsibility: string;
    plannedStartDate: string;
    plannedEndDate: string;
  };
  updateStatus: 'MISSING' | 'DRAFT';
  draftDocumentId: string | null;
}

export interface IssueNotificationSummary {
  documentId: string;
  eventType: 'ISSUE_REPORTED' | 'ISSUE_ASSIGNED' | 'ISSUE_COMMENTED' | 'ISSUE_STATUS_CHANGED';
  message: string;
  isRead: boolean;
  readAt: string | null;
  projectIssue?: {
    documentId: string;
    title: string;
    status: ProjectIssueStatus;
    severity: ProjectIssueSeverity;
    projectDocumentId: string | null;
    projectName: string | null;
    projectKey: string | null;
  } | null;
  issue: {
    documentId: string;
    title: string;
    status: TaskIssueStatus;
    severity: TaskIssueSeverity;
    projectDocumentId: string | null;
    taskDocumentId: string | null;
  } | null;
  createdAt: string | null;
}

export interface ResourceAvailabilitySummary {
  asOfDate: string;
  currentAllocationsCount: number;
  activeProjectsCount: number;
  upcomingAllocationsCount: number;
  completedAssignmentsCount: number;
  cancelledAssignmentsCount: number;
}

export interface ProjectAllocationSummary {
  documentId: string;
  responsibility: string;
  status: AllocationStatus;
  plannedStartDate: string;
  plannedEndDate: string;
  actualStartDate: string | null;
  actualEndDate: string | null;
  notes: string | null;
  company?: CompanySummary | null;
  resourceMembership?: CompanyMembershipSummary | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status: ProjectStatus;
    priority: ProjectPriority;
  } | null;
  createdByMembership?: CompanyMembershipSummary | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AllocationOverrideAuditSummary {
  documentId: string;
  overrideReason: string;
  previousTotalPercent: number;
  newTotalPercent: number;
  allocationPercentBefore: number;
  allocationPercentAfter: number;
  overriddenAt: string;
  resource?: CompanyMembershipSummary | null;
  manager?: CompanyMembershipSummary | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
  } | null;
  allocationDocumentId?: string | null;
}

export interface ResourceWithAvailability extends CompanyMembershipSummary {
  teams: ProjectTeamRef[];
  isInMyTeam?: boolean;
  myTeamNames?: string[];
  availability: ResourceAvailabilitySummary;
  allocations?: ProjectAllocationSummary[];
  overrideAudits?: AllocationOverrideAuditSummary[];
}

export type V2TaskStatus = 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'IN_REVIEW' | 'COMPLETED' | 'CANCELLED';
export type V2TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface TaskAssignmentSummary {
  documentId: string;
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'REMOVED';
  isCurrentFocus: boolean;
  focusChangedAt: string | null;
  assignedAt: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  task: {
    documentId: string;
    title: string;
    status: V2TaskStatus;
    priority: V2TaskPriority;
    plannedStartDate: string | null;
    plannedDueDate: string | null;
    actualCompletedAt?: string | null;
    scheduleState?: TaskScheduleState;
    scheduleStateLabel?: string;
    updatedAt: string | null;
    project: {
      documentId: string;
      name: string;
      projectKey: string;
    } | null;
  } | null;
  resourceMembership: CompanyMembershipSummary | null;
  projectAllocation?: {
    documentId: string;
    responsibility: string;
    status: AllocationStatus;
    plannedStartDate: string;
    plannedEndDate: string;
  } | null;
}

export interface ProjectTaskSummary {
  documentId: string;
  title: string;
  description: string | null;
  status: V2TaskStatus;
  priority: V2TaskPriority;
  plannedStartDate: string | null;
  plannedDueDate: string | null;
  actualStartDate: string | null;
  actualCompletedAt: string | null;
  scheduleState?: TaskScheduleState;
  scheduleStateLabel?: string;
  isOverdue?: boolean;
  company: CompanySummary | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status: ProjectStatus;
  } | null;
  team: {
    documentId: string;
    name: string;
    status: TeamStatus;
  } | null;
  createdByMembership: CompanyMembershipSummary | null;
  assignments: Array<{
    documentId: string;
    status: string;
    isCurrentFocus: boolean;
    focusChangedAt: string | null;
    assignedAt: string | null;
    resourceMembership: CompanyMembershipSummary | null;
  }>;
  createdAt: string | null;
  updatedAt: string | null;
}

export type DependencyCategory = 'INTERNAL_TASK' | 'CROSS_TEAM' | 'EXTERNAL';
export type DependencyRelationshipType =
  | 'FINISH_TO_START'
  | 'START_TO_START'
  | 'FINISH_TO_FINISH'
  | 'START_TO_FINISH';
export type DependencyStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'DELAYED' | 'CRITICAL';

export interface DependencySummary {
  documentId: string;
  category: DependencyCategory;
  relationshipType: DependencyRelationshipType | null;
  status: DependencyStatus;
  isHoldingUpWork: boolean;
  description: string | null;
  externalTitle: string | null;
  externalOwner: string | null;
  externalReference: string | null;
  expectedDate: string | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
  } | null;
  dependentTask: {
    documentId: string;
    title: string;
    status: V2TaskStatus;
    team: { documentId: string; name: string } | null;
  } | null;
  predecessorTask: {
    documentId: string;
    title: string;
    status: V2TaskStatus;
    team: { documentId: string; name: string } | null;
  } | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface CurrentWorkItem {
  resource: CompanyMembershipSummary | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status: ProjectStatus;
  } | null;
  responsibility: string;
  allocationStatus: AllocationStatus;
  currentFocusTask: {
    assignmentDocumentId: string;
    taskDocumentId: string;
    title: string;
    status: V2TaskStatus;
    plannedDueDate?: string | null;
    scheduleState?: TaskScheduleState;
    scheduleStateLabel?: string;
    focusChangedAt: string | null;
    updatedAt: string | null;
  } | null;
  otherAssignedTasks: Array<{
    assignmentDocumentId: string;
    taskDocumentId: string;
    title: string;
    status: V2TaskStatus;
    plannedDueDate?: string | null;
    scheduleState?: TaskScheduleState;
    scheduleStateLabel?: string;
    updatedAt: string | null;
  }>;
  lastActivityAt: string | null;
}

export type DailyLogStatus = 'DRAFT' | 'SUBMITTED';

export interface DailyLogSummary {
  documentId: string;
  updateDate: string;
  completedWork: string;
  plannedWork: string;
  additionalNotes: string | null;
  issuesOrAssistanceNeeded?: string | null;
  status: DailyLogStatus;
  submittedAt: string | null;
  isGeneral: boolean;
  company: CompanySummary | null;
  resourceMembership: CompanyMembershipSummary | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status: ProjectStatus;
  } | null;
  relatedAssignments?: Array<{
    documentId: string;
    status: string;
    isCurrentFocus: boolean;
    task: {
      documentId: string;
      title: string;
      status: V2TaskStatus;
      project: {
        documentId: string;
        name: string;
        projectKey: string;
      } | null;
    } | null;
  }>;
  relatedDependencies?: Array<{
    documentId: string;
    category: DependencyCategory;
    relationshipType: DependencyRelationshipType | null;
    status: DependencyStatus;
    externalTitle: string | null;
    description: string | null;
    project: {
      documentId: string;
      name: string;
      projectKey: string;
    } | null;
    dependentTask: {
      documentId: string;
      title: string;
      status: V2TaskStatus;
    } | null;
    predecessorTask: {
      documentId: string;
      title: string;
      status: V2TaskStatus;
    } | null;
  }>;
  createdAt: string | null;
  updatedAt: string | null;
}

export type KbArticleCategory =
  | 'FRONTEND'
  | 'BACKEND'
  | 'DATABASE'
  | 'DEVOPS'
  | 'TESTING'
  | 'DESIGN'
  | 'DOCUMENTATION'
  | 'OTHER';

export type KbArticleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type KbResourceType = 'KT_DOC' | 'RECORDING_VIDEO' | 'NOTES';

export interface KbAttachment {
  id: number;
  documentId: string | null;
  name: string;
  ext: string;
  mime: string;
  size: number;
  url: string;
}

export interface KbArticleSummary {
  documentId: string;
  title: string;
  slug: string;
  summary: string | null;
  content: string;
  category: KbArticleCategory;
  tags: string[];
  status: KbArticleStatus;
  resourceType?: KbResourceType;
  videoUrl?: string | null;
  attachments?: KbAttachment[];
  articlePublishedAt: string | null;
  company: CompanySummary | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status?: ProjectStatus | null;
  } | null;
  authorMembership: CompanyMembershipSummary | null;
  relatedTask: {
    documentId: string;
    title: string;
    status: V2TaskStatus;
    project: {
      documentId: string;
      name: string;
      projectKey: string;
    } | null;
  } | null;
  relatedDependency: {
    documentId: string;
    category: DependencyCategory;
    relationshipType: DependencyRelationshipType | null;
    status: DependencyStatus;
    externalTitle: string | null;
    dependentTask: {
      documentId: string;
      title: string;
    } | null;
    predecessorTask: {
      documentId: string;
      title: string;
    } | null;
  } | null;
  createdAt: string | null;
  updatedAt: string | null;
}

/* ---------- Legacy 1.0 Types (kept for backward compatibility) ---------- */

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

/* ---------- Phase 7 Dashboard Types ---------- */

export interface DashboardTaskLite {
  documentId: string;
  title: string;
  status: V2TaskStatus;
  priority: V2TaskPriority;
  plannedStartDate: string | null;
  plannedDueDate: string | null;
  actualCompletedAt: string | null;
  scheduleState?: TaskScheduleState;
  scheduleStateLabel?: string;
  isOverdue: boolean;
  updatedAt: string | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status: ProjectStatus;
  } | null;
  team: {
    documentId: string;
    name: string;
  } | null;
}

export interface DashboardDependencyLite {
  documentId: string;
  category: DependencyCategory;
  relationshipType: DependencyRelationshipType | null;
  status: DependencyStatus;
  isHoldingUpWork: boolean;
  description: string | null;
  externalTitle: string | null;
  externalOwner: string | null;
  expectedDate: string | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
  } | null;
  dependentTask: {
    documentId: string;
    title: string;
    status: V2TaskStatus;
  } | null;
  predecessorTask: {
    documentId: string;
    title: string;
    status: V2TaskStatus;
  } | null;
}

export interface DashboardProjectItem {
  documentId: string;
  name: string;
  projectKey: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  plannedStartDate: string | null;
  targetEndDate: string | null;
  completedTaskCount: number;
  totalTaskCount: number;
  blockedTaskCount?: number;
  completedOnTimeCount?: number;
  completedLateCount?: number;
  completedDateUnavailableCount?: number;
  overdueTaskCount: number;
  outstandingDependencyCount: number;
  managers: CompanyMembershipSummary[];
}

export interface DashboardDailyUpdatePreview {
  documentId: string;
  updateDate: string;
  status: DailyLogStatus;
  submittedAt: string | null;
  isGeneral: boolean;
  completedWork: string;
  plannedWork: string;
  resourceMembership?: CompanyMembershipSummary | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
  } | null;
}

export interface DashboardKbArticlePreview {
  documentId: string;
  title: string;
  slug: string;
  summary: string | null;
  category: KbArticleCategory;
  tags: string[];
  articlePublishedAt: string | null;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
  } | null;
  authorMembership: CompanyMembershipSummary | null;
}

export interface ManagerDashboardData {
  role: 'PRIMARY_OWNER' | 'MANAGER';
  asOfDate: string;
  companyOverview: {
    company: CompanySummary | null;
    activeTeamCount: number;
    activeProjectCount: number;
    activeResourceCount: number;
    activeManagerCount: number;
  };
  ownerSection: {
    subscription: {
      documentId: string;
      planCode: PlanCode;
      planName: string;
      billingCycle: BillingCycle;
      status: SubscriptionStatus;
      startDate: string | null;
      expiryDate: string | null;
    } | null;
    recentTransactions: Array<{
      documentId: string;
      transactionRef: string;
      status: string;
      amount: number;
      currency: string;
      attemptedAt: string | null;
    }>;
    pendingOwnershipTransfers: Array<{
      documentId: string;
      status: string;
      expiresAt: string | null;
      fromMembership: CompanyMembershipSummary | null;
      toMembership: CompanyMembershipSummary | null;
    }>;
  } | null;
  projectOverview: {
    totalProjects: number;
    countsByStatus: Record<ProjectStatus, number>;
    upcomingDeadlines: DashboardProjectItem[];
    projectsWithOverdueTasks: DashboardProjectItem[];
    items: DashboardProjectItem[];
  };
  resourceOverview: {
    totalActiveResources: number;
    resourcesWithActiveAllocations: number;
    inactiveWithUnresolvedAllocations: Array<{
      membership: CompanyMembershipSummary;
      unresolvedAllocationCount: number;
    }>;
    items: Array<{
      membership: CompanyMembershipSummary;
      activeProjectsCount: number;
      currentProjects: Array<{
        projectDocumentId: string | null;
        projectName: string;
        projectKey: string;
        responsibility: string;
        status: AllocationStatus;
      }>;
      currentTasksByProject: Array<{
        projectDocumentId: string | null;
        projectName: string;
        projectKey: string;
        currentFocusTask: CurrentWorkItem['currentFocusTask'];
      }>;
    }>;
  };
  taskDependencyOverview: {
    totalActiveTasks: number;
    tasksByStatus: Record<V2TaskStatus, number>;
    completedTasks: number;
    overdueTasksCount: number;
    overdueTasks: DashboardTaskLite[];
    blockedTasksCount: number;
    blockedTasks: Array<
      DashboardTaskLite & {
        blockingDependency: DashboardDependencyLite;
      }
    >;
    criticalDependenciesCount: number;
    delayedDependenciesCount: number;
    dependencies: DashboardDependencyLite[];
    affectedProjects: Array<{
      documentId: string;
      name: string;
      projectKey: string;
      reasons: string[];
    }>;
  };
  currentWork: CurrentWorkItem[];
  dailyUpdatesOverview: {
    submittedTodayCount: number;
    recentUpdates: DashboardDailyUpdatePreview[];
  };
  knowledgeOverview: {
    recentPublishedArticles: DashboardKbArticlePreview[];
  };
}

export interface ResourceDashboardData {
  role: 'RESOURCE';
  asOfDate: string;
  company: CompanySummary | null;
  membership: CompanyMembershipSummary | null;
  personalOverview: {
    activeAllocationCount: number;
    activeProjectsCount: number;
    activeAssignedTaskCount: number;
    inProgressTaskCount: number;
    blockedTaskCount?: number;
    completedTaskCount: number;
    completedOnTimeCount?: number;
    completedLateCount?: number;
    completedDateUnavailableCount?: number;
    overdueTaskCount: number;
  };
  myCurrentWork: Array<{
    allocationDocumentId: string;
    allocationStatus: AllocationStatus;
    responsibility: string;
    plannedStartDate: string;
    plannedEndDate: string;
    project: {
      documentId: string;
      name: string;
      projectKey: string;
      status: ProjectStatus;
    } | null;
    currentFocusTask: {
      assignmentDocumentId: string;
      taskDocumentId: string;
      title: string;
      status: V2TaskStatus;
      plannedDueDate: string | null;
      scheduleState?: TaskScheduleState;
      scheduleStateLabel?: string;
      focusChangedAt: string | null;
      updatedAt: string | null;
    } | null;
    assignedTasksCount: number;
  }>;
  myTasks: {
    assignedTasks: DashboardTaskLite[];
    inProgressTasks: DashboardTaskLite[];
    inReviewTasks: DashboardTaskLite[];
    completedTasks: DashboardTaskLite[];
    upcomingDueTasks: DashboardTaskLite[];
    overdueTasks: DashboardTaskLite[];
  };
  myAllocations: {
    currentAllocations: Array<{
      documentId: string;
      responsibility: string;
      status: AllocationStatus;
      plannedStartDate: string;
      plannedEndDate: string;
      project: {
        documentId: string;
        name: string;
        projectKey: string;
        status: ProjectStatus;
      } | null;
    }>;
    upcomingAllocations: Array<{
      documentId: string;
      responsibility: string;
      status: AllocationStatus;
      plannedStartDate: string;
      plannedEndDate: string;
      project: {
        documentId: string;
        name: string;
        projectKey: string;
        status: ProjectStatus;
      } | null;
    }>;
    historicalAllocations: Array<{
      documentId: string;
      responsibility: string;
      status: AllocationStatus;
      plannedStartDate: string;
      plannedEndDate: string;
      project: {
        documentId: string;
        name: string;
        projectKey: string;
        status: ProjectStatus;
      } | null;
    }>;
    summary: ResourceAvailabilitySummary;
  };
  myDailyUpdates: {
    todayGeneralUpdate: DashboardDailyUpdatePreview | null;
    todayProjectUpdates: DashboardDailyUpdatePreview[];
    recentUpdates: DashboardDailyUpdatePreview[];
  };
  dependenciesAffectingWork: DashboardDependencyLite[];
  knowledgeBase: {
    recentPublishedArticles: DashboardKbArticlePreview[];
  };
}

export type ProjectScheduleHealth =
  | 'NOT_STARTED'
  | 'ON_SCHEDULE'
  | 'DUE_SOON'
  | 'OVERDUE'
  | 'COMPLETED'
  | 'ON_HOLD'
  | 'ARCHIVED';

export interface ProjectTrackingTaskItem {
  assignmentDocumentId: string;
  taskDocumentId: string;
  title: string;
  status: V2TaskStatus;
  priority: TaskPriority;
  plannedDueDate: string | null;
  actualCompletedAt: string | null;
  scheduleState: TaskScheduleState;
  scheduleStateLabel: string;
  updatedAt: string | null;
}

export interface ProjectTrackingDailyUpdate {
  documentId: string;
  updateDate: string;
  status: 'DRAFT' | 'SUBMITTED';
  completedWork: string;
  plannedWork: string;
  additionalNotes: string | null;
  submittedAt: string | null;
  updatedAt: string | null;
  resourceMembership: CompanyMembershipSummary | null;
  relatedAssignments: Array<{
    documentId: string;
    taskDocumentId: string | null;
    taskTitle: string;
    taskStatus: V2TaskStatus | null;
  }>;
  relatedDependencies: Array<{
    documentId: string;
    category: DependencyCategory;
    relationshipType: DependencyRelationshipType | null;
    status: DependencyStatus;
    dependentTaskTitle: string | null;
    predecessorTaskTitle: string | null;
    externalTitle: string | null;
  }>;
}

export interface ProjectTrackingAllocation {
  documentId: string;
  responsibility: string;
  status: AllocationStatus;
  plannedStartDate: string;
  plannedEndDate: string;
  actualStartDate: string | null;
  actualEndDate: string | null;
}

export interface ProjectTrackingActiveResource {
  resource: CompanyMembershipSummary | null;
  allocation: ProjectTrackingAllocation;
  currentFocus: ProjectTrackingTaskItem | null;
  otherAssignedTasks: ProjectTrackingTaskItem[];
  todayDailyUpdate: ProjectTrackingDailyUpdate | null;
}

export interface ProjectTrackingOtherAllocation {
  resource: CompanyMembershipSummary | null;
  allocation: ProjectTrackingAllocation;
}

export interface ProjectTrackingDependencyItem extends DashboardDependencyLite {
  affectedResources: Array<{
    documentId: string;
    displayName: string;
  }>;
}

export interface ProjectTrackingData {
  asOfDate: string;
  project: ProjectSummary;
  scheduleHealth: ProjectScheduleHealth;
  taskSummary: {
    totalTasks: number;
    eligibleTasksCount: number;
    countsByStatus: Record<V2TaskStatus, number>;
    pendingTasksCount: number;
    inProgressTasksCount: number;
    blockedTasksCount: number;
    inReviewTasksCount: number;
    completedTasksCount: number;
    cancelledTasksCount: number;
    completedOnTimeCount: number;
    completedLateCount: number;
    completedDateUnavailableCount: number;
    dueSoonTasksCount: number;
    overdueTasksCount: number;
  };
  tasks: DashboardTaskLite[];
  activeResources: ProjectTrackingActiveResource[];
  plannedAllocations: ProjectTrackingOtherAllocation[];
  onHoldAllocations: ProjectTrackingOtherAllocation[];
  historicalAllocations: ProjectTrackingOtherAllocation[];
  todayDailyUpdates: ProjectTrackingDailyUpdate[];
  dependencySummary: {
    totalDependencies: number;
    unresolvedCount: number;
    criticalCount: number;
    delayedCount: number;
  };
  dependencies: ProjectTrackingDependencyItem[];
  issueSummary: {
    totalIssues: number;
    unresolvedCount: number;
    openCount: number;
    acknowledgedCount: number;
    inProgressCount: number;
    resolvedCount: number;
    closedCount: number;
    criticalCount: number;
  };
  taskIssues: TaskIssueSummary[];
}

// ============================================================
// TeamPulse 2.0 — Two-Stage Daily Plans, Revisions, Follow-Ups
// ============================================================

export type PlanItemOutcome = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';
export type MorningStageStatus = 'PENDING' | 'SUBMITTED' | 'LATE';
export type EodStageStatus = 'NOT_DUE' | 'AWAITING' | 'SUBMITTED' | 'LATE' | 'OVERDUE';
export type FollowUpStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

export interface DailyPlanItemSummary {
  documentId: string;
  project: {
    documentId: string;
    name: string;
    projectKey: string;
    status: ProjectStatus;
  } | null;
  projectSnapshotName: string | null;
  projectSnapshotKey: string | null;
  plannedWork: string;
  expectedOutcome: string | null;
  notes: string | null;
  outcome: PlanItemOutcome;
  actualCompletedWork: string | null;
  remainingWork: string | null;
  blockerDetails: string | null;
  nextSteps: string | null;
  sortOrder: number;
}

export interface DailyPlanRevisionSummary {
  documentId: string;
  revisionType: string;
  dailyPlanItemDocumentId: string | null;
  previousPlannedWork: string | null;
  newPlannedWork: string | null;
  previousProjectName: string | null;
  newProjectName: string | null;
  reason: string | null;
  changedBy: CompanyMembershipSummary | null;
  changedAt: string | null;
}

export interface ManagerFollowUpSummary {
  documentId: string;
  title: string;
  internalNote: string;
  status: FollowUpStatus;
  history: Array<{
    action: string;
    previousStatus?: string;
    status: string;
    note: string;
    actorName: string;
    actorDocumentId: string;
    at: string;
  }>;
  dailyPlanDocumentId: string | null;
  dailyPlanWorkingDate: string | null;
  dailyPlanItem: {
    documentId: string;
    plannedWork: string;
    projectName: string | null;
  } | null;
  resourceMembership: CompanyMembershipSummary | null;
  createdByMembership: CompanyMembershipSummary | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface DailyPlanSummary {
  documentId: string;
  workingDate: string;
  morningSubmittedAt: string | null;
  eodSubmittedAt: string | null;
  morningOnTime: boolean | null;
  eodOnTime: boolean | null;
  morningStatus: MorningStageStatus;
  eodStatus: EodStageStatus;
  overallOutcome: PlanItemOutcome;
  revisionCount: number;
  amendmentReason: string | null;
  resourceMembership: CompanyMembershipSummary | null;
  items: DailyPlanItemSummary[];
  revisions: DailyPlanRevisionSummary[];
  followUps?: ManagerFollowUpSummary[];
}

export interface DailyReminderSummary {
  documentId: string;
  workingDate: string;
  reminderType: 'MORNING_PLAN' | 'EOD_REPORT';
  title: string;
  message: string;
  linkHref: string;
  sentAt: string | null;
  deliveryStatus: 'IN_APP_SENT' | 'DISMISSED' | 'COMPLETED';
  readAt: string | null;
  resourceMembership: CompanyMembershipSummary | null;
}

export interface ManagerRosterRow {
  resourceMembership: CompanyMembershipSummary;
  workingDate: string;
  assignedProjects: Array<{
    documentId: string;
    name: string;
    projectKey: string;
    status: ProjectStatus;
    responsibility: string;
  }>;
  hasNoAssignment: boolean;
  morningStatus: MorningStageStatus;
  morningSubmittedAt: string | null;
  morningOnTime: boolean | null;
  eodStatus: EodStageStatus;
  eodSubmittedAt: string | null;
  eodOnTime: boolean | null;
  workOutcome: PlanItemOutcome;
  plannedWorkPreview: string | null;
  itemsCount: number;
  items: DailyPlanItemSummary[];
  revisionCount: number;
  blockedCount: number;
  openFollowUpsCount: number;
  dailyPlanDocumentId: string | null;
  legacyUpdatesCount: number;
}

export interface WeeklySummaryData {
  weekStart: string;
  weekEnd: string;
  timeZone: string;
  submissionOverview: {
    totalActiveResources: number;
    workingDaysElapsed: number;
    morningPlansSubmitted: number;
    eodReportsSubmitted: number;
    missingSubmissions: number;
    onTimeSubmissions: number;
    lateSubmissions: number;
  };
  outcomeOverview: {
    completedItems: number;
    inProgressItems: number;
    blockedItems: number;
    notStartedItems: number;
  };
  resourceSummaries: Array<{
    resourceMembership: CompanyMembershipSummary;
    assignedProjects: Array<{ documentId: string; name: string; projectKey: string }>;
    plannedItems: number;
    completedItems: number;
    incompleteItems: number;
    blockedItems: number;
    missingDailySubmissions: number;
    openFollowUps: number;
    plans: Array<{
      documentId: string;
      workingDate: string;
      morningSubmittedAt: string | null;
      eodSubmittedAt: string | null;
    }>;
  }>;
  projectSummaries: Array<{
    documentId: string | null;
    name: string;
    projectKey: string;
    participatingResourcesCount: number;
    plannedItems: number;
    completedItems: number;
    inProgressItems: number;
    blockedItems: number;
  }>;
  blockers: Array<{
    itemDocumentId: string;
    dailyPlanDocumentId: string;
    workingDate: string;
    blockerDetails: string;
    plannedWork: string;
    resource: CompanyMembershipSummary | null;
    projectName: string;
    projectKey: string;
    hasFollowUp: boolean;
  }>;
}
