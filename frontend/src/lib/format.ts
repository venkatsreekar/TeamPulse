import type { SanitizedUser } from '@/types/teampulse';

const KOLKATA_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Computes YYYY-MM-DD in Asia/Kolkata using explicit formatToParts(), independent of browser local timezone or UTC.
 */
export function getAsiaKolkataTodayString(input: Date = new Date()): string {
  const parts = KOLKATA_DATE_FORMATTER.formatToParts(input);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new Error('Failed to build Asia/Kolkata date string');
  }

  return `${year}-${month}-${day}`;
}

export function isContributorRole(roleName?: string | null): boolean {
  return roleName === 'Developer' || roleName === 'Tester' || roleName === 'Resource';
}

export function getUserDisplayName(user?: SanitizedUser | null): string {
  if (!user) return 'Unknown User';
  return (
    user.membership?.displayName?.trim() ||
    user.teamProfile?.displayName?.trim() ||
    user.email
  );
}

export function getUserInitials(user?: SanitizedUser | null): string {
  const name = getUserDisplayName(user);
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return 'TP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function formatCalendarDate(dateValue?: string | null): string {
  if (!dateValue) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateValue);
  if (!match) return dateValue;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Splits a positive minute count into whole days, hours, and remaining minutes.
 */
export function splitDurationMinutes(totalMinutes?: number | null): {
  days: number;
  hours: number;
  minutes: number;
} {
  if (!totalMinutes || totalMinutes <= 0 || !Number.isFinite(totalMinutes)) {
    return { days: 0, hours: 0, minutes: 0 };
  }
  const rounded = Math.floor(totalMinutes);
  const days = Math.floor(rounded / 1440);
  const hours = Math.floor((rounded % 1440) / 60);
  const minutes = rounded % 60;
  return { days, hours, minutes };
}

/**
 * Formats a minute duration cleanly (e.g. "2 days", "3 hrs", "45 mins", "1 day 3 hrs").
 */
export function formatDurationMinutes(totalMinutes?: number | null): string {
  const { days, hours, minutes } = splitDurationMinutes(totalMinutes);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hr' : 'hrs'}`);
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? 'min' : 'mins'}`);
  return parts.length > 0 ? parts.join(' ') : '—';
}

/**
 * Checks whether a task's YYYY-MM-DD due date has passed in Asia/Kolkata while still incomplete.
 */
export function isTaskOverdue(dueDate?: string | null, status?: string): boolean {
  if (!dueDate || status === 'Completed') return false;
  return dueDate < getAsiaKolkataTodayString();
}

/**
 * Validates that a user-provided external URL uses only safe HTTP or HTTPS protocols.
 */
export function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getDefaultPostAuthRoute(user?: SanitizedUser | null): string {
  if (!user) return '/login';
  if (user.company?.status === 'PENDING_ACTIVATION') {
    return '/onboarding';
  }
  const type = user.membership?.membershipType;
  if (type === 'PRIMARY_OWNER' || type === 'MANAGER') {
    return '/manager/dashboard';
  }
  if (type === 'RESOURCE') {
    return '/resource/dashboard';
  }
  return '/dashboard';
}
