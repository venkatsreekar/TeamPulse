import { errors } from '@strapi/utils';

const { ApplicationError } = errors;

export function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }

  const visited = new Set<unknown>();
  let current: any = err;

  while (current && typeof current === 'object' && !visited.has(current)) {
    visited.add(current);

    if (current.code === '23505') {
      return true;
    }

    const message = typeof current.message === 'string' ? current.message.toLowerCase() : '';
    if (
      message.includes('duplicate key value violates unique constraint') ||
      message.includes('this attribute must be unique')
    ) {
      return true;
    }

    current = current.cause ?? current.originalError ?? current.detailError;
  }

  return false;
}

export class ConflictError extends Error {
  status = 409;
  statusCode = 409;
  expose = true;
  details: Record<string, unknown>;

  constructor(message = 'Resource conflict', details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ConflictError';
    this.details = details;
    Object.setPrototypeOf(this, errors.HttpError.prototype);
  }
}

/**
 * Throws a proper Strapi/Koa HTTP 409 Conflict error.
 */
export function throwConflict(_ctx: any, message: string): never {
  throw new ConflictError(message);
}
