import React from 'react';
import type { TaskScheduleState } from '@/types/teampulse';

const SCHEDULE_BADGE_STYLES: Record<TaskScheduleState, { label: string; className: string }> = {
  COMPLETED_ON_TIME: {
    label: 'Completed on time',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  COMPLETED_LATE: {
    label: 'Completed late',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  COMPLETED_DATE_UNAVAILABLE: {
    label: 'Completed — date unavailable',
    className: 'border-slate-200 bg-slate-100 text-slate-600',
  },
  COMPLETED: {
    label: 'Completed',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  OVERDUE: {
    label: 'Overdue',
    className: 'border-rose-200 bg-rose-50 text-rose-700',
  },
  DUE_SOON: {
    label: 'Due soon',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  ON_TRACK: {
    label: 'On track',
    className: 'border-sky-200 bg-sky-50 text-sky-700',
  },
  NO_DEADLINE: {
    label: 'No deadline',
    className: 'border-slate-200 bg-slate-50 text-slate-500',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'border-slate-200 bg-slate-100 text-slate-500',
  },
};

export function TaskScheduleBadge({
  state,
  label,
}: {
  state?: TaskScheduleState | null;
  label?: string | null;
}) {
  if (!state) return null;
  const meta = SCHEDULE_BADGE_STYLES[state] ?? SCHEDULE_BADGE_STYLES.NO_DEADLINE;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.className}`}
    >
      {label || meta.label}
    </span>
  );
}
