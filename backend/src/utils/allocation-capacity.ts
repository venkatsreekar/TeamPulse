import { getAsiaKolkataDateString } from './date';

export const ALLOCATION_STATUSES = [
  'PLANNED',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

export const CAPACITY_COUNTED_STATUSES: readonly AllocationStatus[] = [
  'PLANNED',
  'ACTIVE',
  'ON_HOLD',
];

export interface AllocationIntervalLike {
  id?: number;
  documentId?: string;
  projectId?: number;
  projectDocumentId?: string | null;
  projectName?: string | null;
  projectKey?: string | null;
  responsibility?: string;
  allocationPercent: number;
  status: string;
  plannedStartDate: string;
  plannedEndDate: string;
}

export function intervalsOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  return startA <= endB && endA >= startB;
}

/**
 * Computes the peak overlapping allocation percentage within [windowStart, windowEnd]
 * using a sweep-line over all PLANNED/ACTIVE/ON_HOLD allocations.
 */
export function computeOverlappingCapacity(
  allocations: AllocationIntervalLike[],
  windowStart: string,
  windowEnd: string,
  excludeAllocationId?: number
) {
  const overlapping = allocations.filter((a) => {
    if (excludeAllocationId !== undefined && Number(a.id) === Number(excludeAllocationId)) {
      return false;
    }
    if (!CAPACITY_COUNTED_STATUSES.includes(a.status as AllocationStatus)) {
      return false;
    }
    return intervalsOverlap(a.plannedStartDate, a.plannedEndDate, windowStart, windowEnd);
  });

  if (overlapping.length === 0) {
    return {
      overlappingAllocations: [] as AllocationIntervalLike[],
      peakAllocatedPercent: 0,
      remainingCapacityPercent: 100,
    };
  }

  // Sweep-line across clipped [max(a.start, windowStart), min(a.end, windowEnd)]
  const events: Array<{ date: string; type: number; delta: number }> = [];
  for (const a of overlapping) {
    const start = a.plannedStartDate < windowStart ? windowStart : a.plannedStartDate;
    const end = a.plannedEndDate > windowEnd ? windowEnd : a.plannedEndDate;
    events.push({ date: start, type: 0, delta: Number(a.allocationPercent) });
    events.push({ date: end, type: 1, delta: -Number(a.allocationPercent) });
  }

  // Process starts (type 0) before ends (type 1) on the same date (inclusive endpoints)
  events.sort((x, y) => {
    if (x.date !== y.date) return x.date < y.date ? -1 : 1;
    return x.type - y.type;
  });

  let current = 0;
  let peak = 0;
  for (const ev of events) {
    current += ev.delta;
    if (current > peak) {
      peak = current;
    }
  }

  return {
    overlappingAllocations: overlapping,
    peakAllocatedPercent: peak,
    remainingCapacityPercent: Math.max(0, 100 - peak),
  };
}

/**
 * Computes current (today in Asia/Kolkata) and upcoming capacity summary for a Resource.
 */
export function buildResourceAvailabilitySummary(allocations: AllocationIntervalLike[]) {
  const today = getAsiaKolkataDateString();

  const currentCapacity = computeOverlappingCapacity(allocations, today, today);

  const activeProjects = allocations.filter(
    (a) =>
      a.status === 'ACTIVE' &&
      intervalsOverlap(a.plannedStartDate, a.plannedEndDate, today, today)
  );

  const upcomingAllocations = allocations.filter(
    (a) =>
      (a.status === 'PLANNED' || a.status === 'ACTIVE' || a.status === 'ON_HOLD') &&
      a.plannedStartDate > today
  );

  const completedAssignments = allocations.filter((a) => a.status === 'COMPLETED');
  const cancelledAssignments = allocations.filter((a) => a.status === 'CANCELLED');

  return {
    asOfDate: today,
    totalAllocatedPercent: currentCapacity.peakAllocatedPercent,
    remainingCapacityPercent: currentCapacity.remainingCapacityPercent,
    isOverAllocated: currentCapacity.peakAllocatedPercent > 100,
    currentAllocationsCount: currentCapacity.overlappingAllocations.length,
    activeProjectsCount: activeProjects.length,
    upcomingAllocationsCount: upcomingAllocations.length,
    completedAssignmentsCount: completedAssignments.length,
    cancelledAssignmentsCount: cancelledAssignments.length,
  };
}
