import { errors } from '@strapi/utils';

const { ValidationError } = errors;

const KOLKATA_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Formats a Date into YYYY-MM-DD in Asia/Kolkata using explicit formatToParts().
 */
export function getAsiaKolkataDateString(input: Date = new Date()): string {
  if (!(input instanceof Date) || Number.isNaN(input.getTime())) {
    throw new ValidationError('Invalid date value');
  }

  const parts = KOLKATA_FORMATTER.formatToParts(input);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new Error('Failed to construct Asia/Kolkata date parts');
  }

  return `${year}-${month}-${day}`;
}

/**
 * Validates a strict YYYY-MM-DD calendar date string (rejecting impossible dates like 2026-02-30).
 */
export function assertValidCalendarDate(dateString: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  if (!match) {
    throw new ValidationError('Date must be formatted as YYYY-MM-DD');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() !== month - 1 ||
    utcCheck.getUTCDate() !== day
  ) {
    throw new ValidationError('Invalid calendar date');
  }

  return dateString;
}

/**
 * Normalizes an optional daily update date into YYYY-MM-DD in Asia/Kolkata.
 */
export function normalizeDailyUpdateDate(input?: unknown): string {
  if (input === undefined || input === null || input === '') {
    return getAsiaKolkataDateString(new Date());
  }

  if (typeof input !== 'string') {
    throw new ValidationError('Date must be a YYYY-MM-DD string');
  }

  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return assertValidCalendarDate(trimmed);
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError('Invalid date format; expected YYYY-MM-DD');
  }

  return getAsiaKolkataDateString(parsed);
}
