import { Context, Next } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';

/**
 * Error Handler Middleware
 * 
 * This middleware provides centralized error handling for the application,
 * including logging, error response standardization, and different error types.
 */

// Error response interface
interface ErrorResponse {
  error: string;
  message: string;
  statusCode: number;
  timestamp: string;
  path: string;
  requestId?: string;
  details?: any;
  stack?: string;
}

// Error types
export enum ErrorType {
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  AUTHENTICATION_ERROR = 'AUTHENTICATION_ERROR',
  AUTHORIZATION_ERROR = 'AUTHORIZATION_ERROR',
  NOT_FOUND_ERROR = 'NOT_FOUND_ERROR',
  RATE_LIMIT_ERROR = 'RATE_LIMIT_ERROR',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  EXTERNAL_SERVICE_ERROR = 'EXTERNAL_SERVICE_ERROR',
  WEBSOCKET_ERROR = 'WEBSOCKET_ERROR',
  RTC_ERROR = 'RTC_ERROR',
}

// Custom application error class
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errorType: ErrorType;
  public readonly isOperational: boolean;
  public readonly details?: any;

  constructor(
    message: string,
    statusCode: number = 500,
    errorType: ErrorType = ErrorType.INTERNAL_ERROR,
    isOperational: boolean = true,
    details?: any
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.errorType = errorType;
    this.isOperational = isOperational;
    this.details = details;

    Error.captureStackTrace(this, this.constructor);
  }
}

// Validation error class
export class ValidationError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 400, ErrorType.VALIDATION_ERROR, true, details);
  }
}

// Authentication error class
export class AuthenticationError extends AppError {
  constructor(message: string = 'Authentication required') {
    super(message, 401, ErrorType.AUTHENTICATION_ERROR);
  }
}

// Authorization error class
export class AuthorizationError extends AppError {
  constructor(message: string = 'Insufficient permissions') {
    super(message, 403, ErrorType.AUTHORIZATION_ERROR);
  }
}

// Not found error class
export class NotFoundError extends AppError {
  constructor(resource: string = 'Resource') {
    super(`${resource} not found`, 404, ErrorType.NOT_FOUND_ERROR);
  }
}

// Rate limit error class
export class RateLimitError extends AppError {
  constructor(message: string = 'Rate limit exceeded') {
    super(message, 429, ErrorType.RATE_LIMIT_ERROR);
  }
}

// External service error class
export class ExternalServiceError extends AppError {
  constructor(service: string, message: string, details?: any) {
    super(`${service} service error: ${message}`, 502, ErrorType.EXTERNAL_SERVICE_ERROR, true, details);
  }
}

// WebSocket error class
export class WebSocketError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 400, ErrorType.WEBSOCKET_ERROR, true, details);
  }
}

// RTC error class
export class RTCError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 400, ErrorType.RTC_ERROR, true, details);
  }
}

/**
 * Generate request ID for tracking
 */
function generateRequestId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Log error with appropriate level
 */
function logError(error: Error, context: Context, requestId: string) {
  const logData = {
    requestId,
    method: context.req.method,
    path: context.req.path,
    userAgent: context.req.header('user-agent'),
    ip: context.req.header('x-forwarded-for') || context.req.header('x-real-ip') || 'unknown',
    timestamp: new Date().toISOString(),
    error: {
      name: error.name,
      message: error.message,
      stack: error.stack,
    },
  };

  if (error instanceof AppError) {
    logData.error = {
      ...logData.error,
      statusCode: error.statusCode,
      errorType: error.errorType,
      isOperational: error.isOperational,
      details: error.details,
    };

    // Log operational errors as warnings, non-operational as errors
    if (error.isOperational && error.statusCode < 500) {
      console.warn('Operational error:', JSON.stringify(logData, null, 2));
    } else {
      console.error('Application error:', JSON.stringify(logData, null, 2));
    }
  } else {
    console.error('Unexpected error:', JSON.stringify(logData, null, 2));
  }
}

/**
 * Create standardized error response
 */
function createErrorResponse(
  error: Error,
  context: Context,
  requestId: string
): ErrorResponse {
  const timestamp = new Date().toISOString();
  const path = context.req.path;

  // Handle different error types
  if (error instanceof HTTPException) {
    return {
      error: 'HTTP_EXCEPTION',
      message: error.message,
      statusCode: error.status,
      timestamp,
      path,
      requestId,
    };
  }

  if (error instanceof AppError) {
    const response: ErrorResponse = {
      error: error.errorType,
      message: error.message,
      statusCode: error.statusCode,
      timestamp,
      path,
      requestId,
    };

    // Include details for validation errors
    if (error.details && error.errorType === ErrorType.VALIDATION_ERROR) {
      response.details = error.details;
    }

    // Include stack trace in development
    if (process.env.NODE_ENV === 'development' && !error.isOperational) {
      response.stack = error.stack;
    }

    return response;
  }

  if (error instanceof ZodError) {
    return {
      error: ErrorType.VALIDATION_ERROR,
      message: 'Validation failed',
      statusCode: 400,
      timestamp,
      path,
      requestId,
      details: error.errors.map(err => ({
        field: err.path.join('.'),
        message: err.message,
        code: err.code,
      })),
    };
  }

  // Handle unexpected errors
  const response: ErrorResponse = {
    error: ErrorType.INTERNAL_ERROR,
    message: process.env.NODE_ENV === 'production' 
      ? 'Internal server error' 
      : error.message,
    statusCode: 500,
    timestamp,
    path,
    requestId,
  };

  // Include stack trace in development
  if (process.env.NODE_ENV === 'development') {
    response.stack = error.stack;
  }

  return response;
}

/**
 * Main error handler middleware
 */
export function errorHandler() {
  return async (c: Context, next: Next) => {
    const requestId = generateRequestId();
    c.set('requestId', requestId);

    try {
      await next();
    } catch (error) {
      const err = error as Error;
      
      // Log the error
      logError(err, c, requestId);

      // Create error response
      const errorResponse = createErrorResponse(err, c, requestId);

      // Set response headers
      c.header('X-Request-ID', requestId);
      c.header('Content-Type', 'application/json');

      // Return error response
      return c.json(errorResponse, errorResponse.statusCode);
    }
  };
}

/**
 * 404 Not Found handler
 */
export function notFoundHandler() {
  return (c: Context) => {
    const requestId = c.get('requestId') || generateRequestId();
    
    const errorResponse: ErrorResponse = {
      error: ErrorType.NOT_FOUND_ERROR,
      message: `Route ${c.req.method} ${c.req.path} not found`,
      statusCode: 404,
      timestamp: new Date().toISOString(),
      path: c.req.path,
      requestId,
    };

    c.header('X-Request-ID', requestId);
    return c.json(errorResponse, 404);
  };
}

/**
 * Async error wrapper for route handlers
 */
export function asyncHandler<T extends any[], R>(
  fn: (...args: T) => Promise<R>
) {
  return (...args: T): Promise<R> => {
    return Promise.resolve(fn(...args)).catch((error) => {
      throw error;
    });
  };
}

/**
 * Validation error helper
 */
export function createValidationError(message: string, field?: string, value?: any) {
  const details = field ? { field, value, message } : { message };
  return new ValidationError(message, details);
}

/**
 * External service error helper
 */
export function createExternalServiceError(service: string, originalError: Error) {
  return new ExternalServiceError(service, originalError.message, {
    originalError: originalError.message,
    stack: originalError.stack,
  });
}

/**
 * WebSocket error helper
 */
export function createWebSocketError(message: string, code?: number) {
  return new WebSocketError(message, { code });
}

/**
 * RTC error helper
 */
export function createRTCError(message: string, rtcCode?: string) {
  return new RTCError(message, { rtcCode });
}

/**
 * Handle process-level errors
 */
export function setupGlobalErrorHandlers() {
  // Handle uncaught exceptions
  process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception:', error);
    // Log to external service in production
    process.exit(1);
  });

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    // Log to external service in production
  });

  // Handle SIGTERM gracefully
  process.on('SIGTERM', () => {
    console.log('SIGTERM received, shutting down gracefully');
    process.exit(0);
  });

  // Handle SIGINT gracefully
  process.on('SIGINT', () => {
    console.log('SIGINT received, shutting down gracefully');
    process.exit(0);
  });
}

export default {
  errorHandler,
  notFoundHandler,
  asyncHandler,
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  RateLimitError,
  ExternalServiceError,
  WebSocketError,
  RTCError,
  createValidationError,
  createExternalServiceError,
  createWebSocketError,
  createRTCError,
  setupGlobalErrorHandlers,
};