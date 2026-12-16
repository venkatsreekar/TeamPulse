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
  return roleName === 'Developer' || roleName === 'Tester';
}

export function getUserDisplayName(user?: SanitizedUser | null): string {
  if (!user) return 'Unknown User';
  return user.teamProfile?.displayName?.trim() || user.email;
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
