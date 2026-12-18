export function addCalendarDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function isOverdueTask(task: any, todayKolkata: string): boolean {
  if (!task || !task.plannedDueDate) return false;
  if (task.status === 'COMPLETED' || task.status === 'CANCELLED') return false;
  return String(task.plannedDueDate).slice(0, 10) < todayKolkata;
}

export function countTasksByStatus(tasks: any[]) {
  const counts = {
    TODO: 0,
    IN_PROGRESS: 0,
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
  return {
    documentId: task.documentId,
    title: task.title,
    status: task.status,
    priority: task.priority,
    progressPercent: Number(task.progressPercent ?? 0),
    plannedStartDate: task.plannedStartDate ?? null,
    plannedDueDate: task.plannedDueDate ?? null,
    actualCompletedAt: task.actualCompletedAt ?? null,
    isOverdue: isOverdueTask(task, todayKolkata),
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
