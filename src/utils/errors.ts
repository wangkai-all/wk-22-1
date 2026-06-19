export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, "VALIDATION_ERROR");
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 404, "NOT_FOUND");
  }
}

export class CapacityExceededError extends AppError {
  constructor(message: string) {
    super(message, 409, "CAPACITY_EXCEEDED");
  }
}

export class BenefitNotEligibleError extends AppError {
  constructor(message: string) {
    super(message, 403, "BENEFIT_NOT_ELIGIBLE");
  }
}

export class BookingConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, "BOOKING_CONFLICT");
  }
}

export class PNRValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, "PNR_VALIDATION_FAILED");
  }
}

export function handleError(error: unknown): {
  statusCode: number;
  code: string;
  message: string;
} {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
    };
  }

  if (error instanceof Error) {
    return {
      statusCode: 500,
      code: "INTERNAL_ERROR",
      message: error.message,
    };
  }

  return {
    statusCode: 500,
    code: "UNKNOWN_ERROR",
    message: "An unexpected error occurred",
  };
}
