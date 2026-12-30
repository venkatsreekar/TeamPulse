import { getAsiaKolkataDateString } from './date';

export const ALLOCATION_STATUSES = [
  'PLANNED',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

export const CAPACITY_COUNTED_STATUSES: readonly AllocationStatus[] = ['PLANNED', 'ACTIVE'];

export interface AllocationIntervalLike {
  id?: number;
  documentId?: string;
  projectId?: number;
  projectDocumentId?: string | null;
  projectName?: string | null;
  projectKey?: string | null;
  responsibility?: string;
  status: AllocationStatus | string;
  plannedStartDate: string;
  plannedEndDate: string;
}

/**
 * Returns true if two inclusive [start, end] YYYY-MM-DD intervals overlap.
 */
export function intervalsOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Computes current (today in Asia/Kolkata) and upcoming assignment summary for a Resource.
 * Pure count-based tracking with zero percentage or capacity calculations.
 */
export function buildResourceAvailabilitySummary(allocations: AllocationIntervalLike[]) {
  const today = getAsiaKolkataDateString();

  const currentAllocations = allocations.filter(
    (a) =>
      CAPACITY_COUNTED_STATUSES.includes(a.status as AllocationStatus) &&
      intervalsOverlap(a.plannedStartDate, a.plannedEndDate, today, today)
  );

  const upcomingAllocations = allocations.filter(
    (a) =>
      CAPACITY_COUNTED_STATUSES.includes(a.status as AllocationStatus) &&
      a.plannedStartDate > today
  );

  const completedAssignments = allocations.filter((a) => a.status === 'COMPLETED');
  const cancelledAssignments = allocations.filter((a) => a.status === 'CANCELLED');

  return {
    asOfDate: today,
    currentAllocationsCount: currentAllocations.length,
    activeProjectsCount: new Set(
      currentAllocations.map((a) => a.projectDocumentId ?? a.projectId ?? a.documentId)
    ).size,
    upcomingAllocationsCount: upcomingAllocations.length,
    completedAssignmentsCount: completedAssignments.length,
    cancelledAssignmentsCount: cancelledAssignments.length,
  };
}
