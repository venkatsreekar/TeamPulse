import { getAsiaKolkataDateString } from './date';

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

export const TASK_SCHEDULE_STATE_LABELS: Record<TaskScheduleState, string> = {
  COMPLETED_ON_TIME: 'Completed on time',
  COMPLETED_LATE: 'Completed late',
  COMPLETED_DATE_UNAVAILABLE: 'Completed — date unavailable',
  COMPLETED: 'Completed',
  OVERDUE: 'Overdue',
  DUE_SOON: 'Due soon',
  ON_TRACK: 'On track',
  NO_DEADLINE: 'No deadline',
  CANCELLED: 'Cancelled',
};

export function addCalendarDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function computeTaskScheduleState(task: any, todayKolkata: string): TaskScheduleState {
  if (!task) return 'NO_DEADLINE';
  const status = String(task.status ?? '');
  const due = task.plannedDueDate ? String(task.plannedDueDate).slice(0, 10) : null;

  if (status === 'CANCELLED') return 'CANCELLED';

  if (status === 'COMPLETED') {
    if (!due) return 'COMPLETED';
    if (!task.actualCompletedAt) return 'COMPLETED_DATE_UNAVAILABLE';
    const completedDate = new Date(task.actualCompletedAt);
    if (Number.isNaN(completedDate.getTime())) return 'COMPLETED_DATE_UNAVAILABLE';
    const completedKolkata = getAsiaKolkataDateString(completedDate);
    return completedKolkata <= due ? 'COMPLETED_ON_TIME' : 'COMPLETED_LATE';
  }

  if (!due) return 'NO_DEADLINE';
  if (due < todayKolkata) return 'OVERDUE';
  if (due <= addCalendarDays(todayKolkata, 3)) return 'DUE_SOON';
  return 'ON_TRACK';
}

export function isOverdueTask(task: any, todayKolkata: string): boolean {
  return computeTaskScheduleState(task, todayKolkata) === 'OVERDUE';
}

export function countTasksByStatus(tasks: any[]) {
  const counts = {
    TODO: 0,
    IN_PROGRESS: 0,
    BLOCKED: 0,
    IN_REVIEW: 0,
    COMPLETED: 0,
    CANCELLED: 0,
  };
  for (const t of tasks) {
    const st = String(t?.status ?? '');
    if (st in counts) {
      counts[st as keyof typeof counts] += 1;
    }
  }
  return counts;
}

export function formatTaskLite(task: any, todayKolkata: string) {
  const scheduleState = computeTaskScheduleState(task, todayKolkata);
  return {
    documentId: task.documentId,
    title: task.title,
    status: task.status,
    priority: task.priority,
    plannedStartDate: task.plannedStartDate ?? null,
    plannedDueDate: task.plannedDueDate ?? null,
    actualCompletedAt: task.actualCompletedAt ?? null,
    scheduleState,
    scheduleStateLabel: TASK_SCHEDULE_STATE_LABELS[scheduleState],
    isOverdue: scheduleState === 'OVERDUE',
    updatedAt: task.updatedAt ?? null,
    project: task.project
      ? {
          documentId: task.project.documentId,
          name: task.project.name,
          projectKey: task.project.projectKey,
          status: task.project.status,
        }
      : null,
    team: task.team
      ? {
          documentId: task.team.documentId,
          name: task.team.name,
        }
      : null,
  };
}

export function formatDependencyLite(dep: any) {
  return {
    documentId: dep.documentId,
    category: dep.category,
    relationshipType: dep.relationshipType ?? null,
    status: dep.status,
    isHoldingUpWork: dep.status !== 'COMPLETED',
    description: dep.description ?? null,
    externalTitle: dep.externalTitle ?? null,
    externalOwner: dep.externalOwner ?? null,
    expectedDate: dep.expectedDate ?? null,
    project: dep.project
      ? {
          documentId: dep.project.documentId,
          name: dep.project.name,
          projectKey: dep.project.projectKey,
        }
      : null,
    dependentTask: dep.dependentTask
      ? {
          documentId: dep.dependentTask.documentId,
          title: dep.dependentTask.title,
          status: dep.dependentTask.status,
        }
      : null,
    predecessorTask: dep.predecessorTask
      ? {
          documentId: dep.predecessorTask.documentId,
          title: dep.predecessorTask.title,
          status: dep.predecessorTask.status,
        }
      : null,
  };
}
