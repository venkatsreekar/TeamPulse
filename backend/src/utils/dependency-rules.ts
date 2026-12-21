import { errors } from '@strapi/utils';
import { intervalsOverlap } from './allocation-capacity';
import { getAsiaKolkataDateString } from './date';

const { ValidationError } = errors;

export const DEPENDENCY_CATEGORIES = ['INTERNAL_TASK', 'CROSS_TEAM', 'EXTERNAL'] as const;
export type DependencyCategory = (typeof DEPENDENCY_CATEGORIES)[number];

export const RELATIONSHIP_TYPES = [
  'FINISH_TO_START',
  'START_TO_START',
  'FINISH_TO_FINISH',
  'START_TO_FINISH',
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

export const DEPENDENCY_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'DELAYED',
  'CRITICAL',
] as const;
export type DependencyStatus = (typeof DEPENDENCY_STATUSES)[number];

export const TASK_STATUSES = [
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'IN_REVIEW',
  'COMPLETED',
  'CANCELLED',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export function hasTaskStarted(status: string): boolean {
  return status === 'IN_PROGRESS' || status === 'IN_REVIEW' || status === 'COMPLETED';
}

export function hasTaskFinished(status: string): boolean {
  return status === 'COMPLETED';
}

/**
 * Checks whether adding edge (dependentTaskId depends on predecessorTaskId)
 * creates a direct or indirect cycle in the project's dependency graph.
 */
export function assertNoDependencyCycleFromEdges(
  edges: Array<{ dependentTaskId: number; predecessorTaskId: number }>,
  dependentTaskId: number,
  predecessorTaskId: number
) {
  if (dependentTaskId === predecessorTaskId) {
    throw new ValidationError('A task cannot depend on itself');
  }

  const prereqsMap = new Map<number, number[]>();
  for (const edge of edges) {
    if (!edge.dependentTaskId || !edge.predecessorTaskId) continue;
    const list = prereqsMap.get(edge.dependentTaskId) ?? [];
    list.push(edge.predecessorTaskId);
    prereqsMap.set(edge.dependentTaskId, list);
  }

  const visited = new Set<number>();
  const queue: number[] = [predecessorTaskId];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === dependentTaskId) {
      throw new ValidationError(
        'Circular dependency detected: this relationship would create a dependency cycle'
      );
    }
    if (visited.has(curr)) continue;
    visited.add(curr);

    const nexts = prereqsMap.get(curr) ?? [];
    for (const n of nexts) {
      if (!visited.has(n)) {
        queue.push(n);
      }
    }
  }
}

export async function assertNoDependencyCycle(
  strapi: any,
  projectId: number,
  dependentTaskId: number,
  predecessorTaskId: number
) {
  if (dependentTaskId === predecessorTaskId) {
    throw new ValidationError('A task cannot depend on itself');
  }

  const existingDeps = await strapi.db.query('api::dependency.dependency').findMany({
    where: {
      project: { id: projectId },
    },
    populate: {
      dependentTask: { select: ['id'] },
      predecessorTask: { select: ['id'] },
    },
  });

  const edges = (existingDeps as any[])
    .map((dep) => ({
      dependentTaskId: Number(dep.dependentTask?.id),
      predecessorTaskId: Number(dep.predecessorTask?.id),
    }))
    .filter((e) => e.dependentTaskId && e.predecessorTaskId);

  assertNoDependencyCycleFromEdges(edges, dependentTaskId, predecessorTaskId);
}

export interface BlockingDependencyInfo {
  dependencyDocumentId: string;
  category: DependencyCategory;
  relationshipType: RelationshipType | null;
  reason: string;
  predecessorTitle: string;
  predecessorStatus: string;
}

/**
 * Evaluates all dependencies for `taskId` against a proposed `nextStatus`.
 * Returns a list of unsatisfied blocking dependencies.
 */
export async function getUnsatisfiedDependenciesForStatus(
  strapi: any,
  taskId: number,
  nextStatus: TaskStatus
): Promise<BlockingDependencyInfo[]> {
  const willStart = hasTaskStarted(nextStatus);
  const willFinish = hasTaskFinished(nextStatus);
  if (!willStart && !willFinish) {
    return [];
  }

  const deps = await strapi.db.query('api::dependency.dependency').findMany({
    where: {
      dependentTask: { id: taskId },
    },
    populate: {
      predecessorTask: { select: ['id', 'documentId', 'title', 'status'] },
    },
  });

  const blockers: BlockingDependencyInfo[] = [];

  for (const dep of deps as any[]) {
    if (dep.category === 'EXTERNAL') {
      const rel: RelationshipType = dep.relationshipType || 'FINISH_TO_START';
      const extTitle = dep.externalTitle || 'External dependency';
      const extStarted = dep.status === 'IN_PROGRESS' || dep.status === 'COMPLETED';
      const extFinished = dep.status === 'COMPLETED';

      if (rel === 'FINISH_TO_START' && willStart && !extFinished) {
        blockers.push({
          dependencyDocumentId: dep.documentId,
          category: dep.category,
          relationshipType: rel,
          predecessorTitle: extTitle,
          predecessorStatus: dep.status,
          reason: `FS dependency "${extTitle}" is ${dep.status} and must be COMPLETED before starting`,
        });
      } else if (rel === 'START_TO_START' && willStart && !extStarted) {
        blockers.push({
          dependencyDocumentId: dep.documentId,
          category: dep.category,
          relationshipType: rel,
          predecessorTitle: extTitle,
          predecessorStatus: dep.status,
          reason: `SS dependency "${extTitle}" is ${dep.status} and must start before this task can start`,
        });
      } else if (rel === 'FINISH_TO_FINISH' && willFinish && !extFinished) {
        blockers.push({
          dependencyDocumentId: dep.documentId,
          category: dep.category,
          relationshipType: rel,
          predecessorTitle: extTitle,
          predecessorStatus: dep.status,
          reason: `FF dependency "${extTitle}" is ${dep.status} and must be COMPLETED before finishing`,
        });
      } else if (rel === 'START_TO_FINISH' && willFinish && !extStarted) {
        blockers.push({
          dependencyDocumentId: dep.documentId,
          category: dep.category,
          relationshipType: rel,
          predecessorTitle: extTitle,
          predecessorStatus: dep.status,
          reason: `SF dependency "${extTitle}" is ${dep.status} and must start before this task can finish`,
        });
      }
      continue;
    }

    const pred = dep.predecessorTask;
    if (!pred) continue;
    const rel = dep.relationshipType as RelationshipType;
    const predStarted = hasTaskStarted(pred.status);
    const predFinished = hasTaskFinished(pred.status);

    if (rel === 'FINISH_TO_START' && willStart && !predFinished) {
      blockers.push({
        dependencyDocumentId: dep.documentId,
        category: dep.category,
        relationshipType: rel,
        predecessorTitle: pred.title,
        predecessorStatus: pred.status,
        reason: `FINISH_TO_START: "${pred.title}" (${pred.status}) must be COMPLETED before this task can start`,
      });
    } else if (rel === 'START_TO_START' && willStart && !predStarted) {
      blockers.push({
        dependencyDocumentId: dep.documentId,
        category: dep.category,
        relationshipType: rel,
        predecessorTitle: pred.title,
        predecessorStatus: pred.status,
        reason: `START_TO_START: "${pred.title}" (${pred.status}) must start before this task can start`,
      });
    } else if (rel === 'FINISH_TO_FINISH' && willFinish && !predFinished) {
      blockers.push({
        dependencyDocumentId: dep.documentId,
        category: dep.category,
        relationshipType: rel,
        predecessorTitle: pred.title,
        predecessorStatus: pred.status,
        reason: `FINISH_TO_FINISH: "${pred.title}" (${pred.status}) must be COMPLETED before this task can finish`,
      });
    } else if (rel === 'START_TO_FINISH' && willFinish && !predStarted) {
      blockers.push({
        dependencyDocumentId: dep.documentId,
        category: dep.category,
        relationshipType: rel,
        predecessorTitle: pred.title,
        predecessorStatus: pred.status,
        reason: `START_TO_FINISH: "${pred.title}" (${pred.status}) must start before this task can finish`,
      });
    }
  }

  return blockers;
}

/**
 * Clears isCurrentFocus & currentFocusKey on all assignments for a task
 * (e.g. when task is completed, cancelled, or no longer IN_PROGRESS).
 */
export async function clearCurrentFocusForTask(strapi: any, taskId: number) {
  const knex = strapi.db.connection;
  if (!(await knex.schema.hasTable('task_assignments'))) return;
  await knex('task_assignments')
    .whereIn(
      'id',
      knex('task_assignments_task_lnk')
        .select('task_assignment_id')
        .where('project_task_id', taskId)
    )
    .where('is_current_focus', true)
    .update({
      is_current_focus: false,
      current_focus_key: null,
      updated_at: new Date(),
    });
}

/**
 * Clears isCurrentFocus & currentFocusKey on all assignments linked to a ProjectAllocation
 * (e.g. when allocation is cancelled or completed).
 */
export async function clearCurrentFocusForAllocation(strapi: any, allocationId: number) {
  const knex = strapi.db.connection;
  if (!(await knex.schema.hasTable('task_assignments'))) return;
  await knex('task_assignments')
    .whereIn(
      'id',
      knex('task_assignments_project_allocation_lnk')
        .select('task_assignment_id')
        .where('project_allocation_id', allocationId)
    )
    .where('is_current_focus', true)
    .update({
      is_current_focus: false,
      current_focus_key: null,
      updated_at: new Date(),
    });
}


/**
 * Checks if a TaskAssignment's Current Focus is still eligible as of today:
 * assignment ACTIVE + task IN_PROGRESS + allocation ACTIVE + allocation covers today.
 */
export function isAssignmentFocusEligible(assignment: any, today = getAsiaKolkataDateString()): boolean {
  if (!assignment?.isCurrentFocus) return false;
  if (assignment.status !== 'ACTIVE') return false;
  if (assignment.task && assignment.task.status !== 'IN_PROGRESS') return false;
  const alloc = assignment.projectAllocation;
  if (!alloc || alloc.status !== 'ACTIVE') return false;
  const aStart = String(alloc.plannedStartDate).slice(0, 10);
  const aEnd = String(alloc.plannedEndDate).slice(0, 10);
  return intervalsOverlap(aStart, aEnd, today, today);
}

/**
 * Validates Current Focus on read and lazily clears any stale focus rows in PostgreSQL
 * (e.g. if the ProjectAllocation expired by date).
 */
export async function pruneStaleFocusOnRead(strapi: any, assignments: any[]): Promise<void> {
  if (!Array.isArray(assignments) || assignments.length === 0) return;
  const today = getAsiaKolkataDateString();
  const staleIds: number[] = [];

  for (const a of assignments) {
    if (a?.isCurrentFocus && !isAssignmentFocusEligible(a, today)) {
      a.isCurrentFocus = false;
      if (a.id) staleIds.push(Number(a.id));
    }
  }

  if (staleIds.length > 0) {
    await strapi.db.connection('task_assignments')
      .whereIn('id', staleIds)
      .update({
        is_current_focus: false,
        current_focus_key: null,
        updated_at: new Date(),
      })
      .catch(() => {});
  }
}
