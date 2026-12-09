/**
 * Typed application errors. Every error carries an HTTP status and a stable
 * machine-readable `code` so API responses are consistent and the frontend can
 * branch on failure modes.
 */

export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "HOSPITAL_DISABLED"
  | "SUBSCRIPTION_EXPIRED"
  | "MODULE_DISABLED"
  | "INTERNAL";

export interface FieldError {
  field: string;
  message: string;
}

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request", details?: unknown) {
    super(400, "BAD_REQUEST", message, details);
  }
}

export class ValidationError extends AppError {
  constructor(fields: FieldError[], message = "Validation failed") {
    super(422, "VALIDATION_ERROR", message, { fields });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super(403, "FORBIDDEN", message);
  }
}

/** A hospital turned away because the root admin disabled it, its subscription is blocked, or a module is off. 403 with its own code so the apps can show the message. */
export class AccessDeniedError extends AppError {
  constructor(code: "HOSPITAL_DISABLED" | "SUBSCRIPTION_EXPIRED" | "MODULE_DISABLED", message: string) {
    super(403, code, message);
  }
}

export class NotFoundError extends AppError {
  constructor(resource = "Resource") {
    super(404, "NOT_FOUND", `${resource} not found`);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict", details?: unknown) {
    super(409, "CONFLICT", message, details);
  }
}

export class RateLimitedError extends AppError {
  constructor(message = "Too many attempts. Try again later.", details?: unknown) {
    super(429, "RATE_LIMITED", message, details);
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
