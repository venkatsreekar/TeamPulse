import React from 'react';
import type {
  AppRoleName,
  BlockerSeverity,
  BlockerStatus,
  KnowledgeCategory,
  TaskPriority,
  TaskStatus,
} from '@/types/teampulse';

const STATUS_STYLES: Record<TaskStatus, { bg: string; text: string; dot: string }> = {
  'To Do': { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400' },
  'In Progress': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-600' },
  Review: { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  Completed: { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
};

const PRIORITY_STYLES: Record<TaskPriority, { bg: string; text: string; dot: string }> = {
  Low: { bg: 'bg-slate-100', text: 'text-slate-600', dot: 'bg-slate-400' },
  Medium: { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  High: { bg: 'bg-rose-50', text: 'text-rose-700', dot: 'bg-rose-500' },
};

const BLOCKER_STATUS_STYLES: Record<BlockerStatus, { bg: string; text: string; dot: string }> = {
  Open: { bg: 'bg-rose-50', text: 'text-rose-700', dot: 'bg-rose-500' },
  'In Progress': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-600' },
  Resolved: { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
};

const CATEGORY_STYLES: Record<KnowledgeCategory, string> = {
  Frontend: 'bg-blue-50 text-blue-700 border-blue-200/70',
  Backend: 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
  Database: 'bg-violet-50 text-violet-700 border-violet-200/70',
  DevOps: 'bg-amber-50 text-amber-700 border-amber-200/70',
  Other: 'bg-slate-100 text-slate-700 border-slate-200',
};

const ROLE_STYLES: Record<AppRoleName, string> = {
  Admin: 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
  'Team Lead': 'bg-blue-50 text-blue-700 border-blue-200/70',
  Developer: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
  Tester: 'bg-teal-50 text-teal-700 border-teal-200/70',
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES['To Do'];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.bg} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {status}
    </span>
  );
}

export function TaskPriorityBadge({ priority }: { priority: TaskPriority }) {
  const style = PRIORITY_STYLES[priority] ?? PRIORITY_STYLES.Medium;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.bg} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {priority}
    </span>
  );
}

export function BlockerStatusBadge({ status }: { status: BlockerStatus }) {
  const style = BLOCKER_STATUS_STYLES[status] ?? BLOCKER_STATUS_STYLES.Open;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.bg} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {status}
    </span>
  );
}

export function BlockerSeverityBadge({ severity }: { severity: BlockerSeverity }) {
  return <TaskPriorityBadge priority={severity} />;
}

export function KnowledgeCategoryBadge({ category }: { category: KnowledgeCategory }) {
  const style = CATEGORY_STYLES[category] ?? CATEGORY_STYLES.Other;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${style}`}
    >
      {category}
    </span>
  );
}

export function RoleBadge({ role }: { role?: AppRoleName | string | null }) {
  const label = (role ?? 'Developer') as AppRoleName;
  const style = ROLE_STYLES[label] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${style}`}
    >
      {label}
    </span>
  );
}

export function InactiveBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 border border-rose-200/70">
      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
      Inactive
    </span>
  );
}

export function ActiveBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 border border-emerald-200/70">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      Active
    </span>
  );
}

export function BlockedTaskBadge({ count = 1 }: { count?: number }) {
  if (!count || count <= 0) return null;
  return (
    <span
      title={`${count} unresolved linked blocker${count > 1 ? 's' : ''}`}
      className="inline-flex items-center gap-1 rounded-full border border-rose-200/80 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
      Blocked{count > 1 ? ` (${count})` : ''}
    </span>
  );
}
