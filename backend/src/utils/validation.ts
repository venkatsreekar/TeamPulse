import { errors } from '@strapi/utils';
import { assertValidCalendarDate } from './date';

const { ValidationError, ForbiddenError } = errors;

export function unwrapBodyData(ctx: any): Record<string, any> {
  const raw = ctx?.request?.body;
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  if (raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)) {
    return raw.data;
  }
  return raw;
}

export function requireNonEmptyString(
  value: unknown,
  fieldName: string,
  options?: { minLength?: number; maxLength?: number }
): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} is required and must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new ValidationError(`${fieldName} cannot be empty`);
  }
  if (options?.minLength !== undefined && trimmed.length < options.minLength) {
    throw new ValidationError(`${fieldName} must be at least ${options.minLength} characters`);
  }
  if (options?.maxLength !== undefined && trimmed.length > options.maxLength) {
    throw new ValidationError(`${fieldName} must be at most ${options.maxLength} characters`);
  }
  return trimmed;
}

export function optionalNullableString(
  value: unknown,
  fieldName: string,
  options?: { maxLength?: number }
): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (options?.maxLength !== undefined && trimmed.length > options.maxLength) {
    throw new ValidationError(`${fieldName} must be at most ${options.maxLength} characters`);
  }
  return trimmed;
}

export function validateEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fieldName: string
): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ValidationError(`${fieldName} must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

export function validateOptionalDate(value: unknown, fieldName: string): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} must be a YYYY-MM-DD string`);
  }
  return assertValidCalendarDate(value.trim());
}

export function validateOptionalHttpUrl(value: unknown, fieldName: string): string | null | undefined {
  const normalized = optionalNullableString(value, fieldName, { maxLength: 1000 });
  if (normalized === undefined || normalized === null) {
    return normalized;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new ValidationError(`${fieldName} must be a valid URL`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError(`${fieldName} must use http or https`);
  }

  return normalized;
}

export function assertOnlyAllowedKeys(
  payload: Record<string, any>,
  allowedKeys: readonly string[],
  errorMessage: string
): void {
  const disallowed = Object.keys(payload).filter((key) => !allowedKeys.includes(key));
  if (disallowed.length > 0) {
    throw new ForbiddenError(`${errorMessage}: ${disallowed.join(', ')}`);
  }
}

export function parsePagination(query: any): { page: number; pageSize: number } {
  const rawPage = query?.pagination?.page ?? query?.page ?? 1;
  const rawPageSize = query?.pagination?.pageSize ?? query?.pageSize ?? 25;

  const page = Math.max(1, Number.parseInt(String(rawPage), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(rawPageSize), 10) || 25));

  return { page, pageSize };
}
