export class ValidationError extends Error {
  constructor(
    message: string,
    public code: string,
    public details?: any
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class ParsingError extends Error {
  constructor(
    message: string,
    public source: string,
    public line?: number
  ) {
    super(message);
    this.name = 'ParsingError';
  }
}

export class HttpError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public response?: any
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function isValidationError(error: unknown): error is ValidationError {
  return error instanceof ValidationError;
}

export function isParsingError(error: unknown): error is ParsingError {
  return error instanceof ParsingError;
}

export function isHttpError(error: unknown): error is HttpError {
  return error instanceof HttpError;
}