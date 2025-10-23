import { z } from 'zod';
import { Context, Next } from 'hono';
import { ValidationError } from '../middleware/error-handler';

/**
 * Validation Utilities
 * 
 * This module provides comprehensive request validation using Zod schemas
 * for body, query parameters, path parameters, and headers.
 */

// Validation target types
type ValidationTarget = 'body' | 'query' | 'param' | 'header';

// Validation configuration
interface ValidationConfig {
  body?: z.ZodSchema;
  query?: z.ZodSchema;
  param?: z.ZodSchema;
  header?: z.ZodSchema;
}

/**
 * Common validation schemas
 */

// UUID validation
export const uuidSchema = z.string().uuid('Invalid UUID format');

// Email validation
export const emailSchema = z.string().email('Invalid email format');

// Password validation (minimum 8 characters, at least one letter and one number)
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/^(?=.*[A-Za-z])(?=.*\d)/, 'Password must contain at least one letter and one number');

// Phone number validation (international format)
export const phoneSchema = z
  .string()
  .regex(/^\+[1-9]\d{1,14}$/, 'Invalid phone number format');

// URL validation
export const urlSchema = z.string().url('Invalid URL format');

// Date validation
export const dateSchema = z.string().datetime('Invalid date format');

// Pagination schemas
export const paginationQuerySchema = z.object({
  page: z.string().regex(/^\d+$/).transform(Number).default('1'),
  limit: z.string().regex(/^\d+$/).transform(Number).default('10'),
  sort: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
});

/**
 * User-related schemas
 */
export const userCreateSchema = z.object({
  email: emailSchema,
  displayName: z.string().min(1, 'Display name is required').max(100),
  photoURL: urlSchema.optional(),
});

export const userUpdateSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  photoURL: urlSchema.optional(),
});

/**
 * Team-related schemas
 */
export const teamCreateSchema = z.object({
  name: z.string().min(1, 'Team name is required').max(100),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().default(false),
});

export const teamUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().optional(),
});

export const teamMemberInviteSchema = z.object({
  email: emailSchema,
  role: z.enum(['member', 'admin']).default('member'),
});

/**
 * Voice room schemas
 */
export const voiceRoomCreateSchema = z.object({
  name: z.string().min(1, 'Room name is required').max(100),
  description: z.string().max(500).optional(),
  maxParticipants: z.number().int().min(2).max(50).default(10),
  isPublic: z.boolean().default(false),
  teamId: uuidSchema.optional(),
});

export const voiceRoomUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  maxParticipants: z.number().int().min(2).max(50).optional(),
  isPublic: z.boolean().optional(),
});

export const voiceRoomJoinSchema = z.object({
  roomId: uuidSchema,
  userId: uuidSchema,
});

/**
 * Break session schemas
 */
export const breakSessionCreateSchema = z.object({
  teamId: uuidSchema,
  duration: z.number().int().min(5).max(60), // 5-60 minutes
  type: z.enum(['short', 'long']).default('short'),
  scheduledAt: dateSchema.optional(),
});

export const breakSessionUpdateSchema = z.object({
  duration: z.number().int().min(5).max(60).optional(),
  type: z.enum(['short', 'long']).optional(),
  scheduledAt: dateSchema.optional(),
});

/**
 * RTC token schemas
 */
export const rtcTokenRequestSchema = z.object({
  roomId: z.string().min(1, 'Room ID is required'),
  userId: z.string().min(1, 'User ID is required'),
  role: z.enum(['host', 'participant']).default('participant'),
  privileges: z.object({
    publishAudio: z.boolean().default(true),
    publishVideo: z.boolean().default(false),
    subscribe: z.boolean().default(true),
  }).optional(),
});

/**
 * WebSocket message schemas
 */
export const wsMessageSchema = z.object({
  type: z.enum([
    'join_room',
    'leave_room',
    'participant_joined',
    'participant_left',
    'participant_updated',
    'room_updated',
    'audio_level',
    'connection_quality',
    'error',
  ]),
  payload: z.record(z.any()),
  timestamp: z.number().optional(),
});

/**
 * Parameter schemas
 */
export const roomIdParamSchema = z.object({
  roomId: uuidSchema,
});

export const userIdParamSchema = z.object({
  userId: uuidSchema,
});

export const teamIdParamSchema = z.object({
  teamId: uuidSchema,
});

export const sessionIdParamSchema = z.object({
  sessionId: uuidSchema,
});

/**
 * Validation middleware factory
 */
export function validate(config: ValidationConfig) {
  return async (c: Context, next: Next) => {
    const errors: Record<string, any> = {};

    try {
      // Validate body
      if (config.body) {
        try {
          const body = await c.req.json();
          const validatedBody = config.body.parse(body);
          c.set('validatedBody', validatedBody);
        } catch (error) {
          if (error instanceof z.ZodError) {
            errors.body = error.errors;
          } else {
            errors.body = [{ message: 'Invalid JSON body' }];
          }
        }
      }

      // Validate query parameters
      if (config.query) {
        try {
          const query = c.req.query();
          const validatedQuery = config.query.parse(query);
          c.set('validatedQuery', validatedQuery);
        } catch (error) {
          if (error instanceof z.ZodError) {
            errors.query = error.errors;
          }
        }
      }

      // Validate path parameters
      if (config.param) {
        try {
          const param = c.req.param();
          const validatedParam = config.param.parse(param);
          c.set('validatedParam', validatedParam);
        } catch (error) {
          if (error instanceof z.ZodError) {
            errors.param = error.errors;
          }
        }
      }

      // Validate headers
      if (config.header) {
        try {
          const headers = Object.fromEntries(
            Object.entries(c.req.header()).map(([key, value]) => [
              key.toLowerCase(),
              value,
            ])
          );
          const validatedHeaders = config.header.parse(headers);
          c.set('validatedHeaders', validatedHeaders);
        } catch (error) {
          if (error instanceof z.ZodError) {
            errors.header = error.errors;
          }
        }
      }

      // If there are validation errors, throw ValidationError
      if (Object.keys(errors).length > 0) {
        throw new ValidationError('Validation failed', errors);
      }

      await next();
    } catch (error) {
      throw error;
    }
  };
}

/**
 * Convenience validation functions
 */

// Validate body only
export function validateBody(schema: z.ZodSchema) {
  return validate({ body: schema });
}

// Validate query only
export function validateQuery(schema: z.ZodSchema) {
  return validate({ query: schema });
}

// Validate params only
export function validateParams(schema: z.ZodSchema) {
  return validate({ param: schema });
}

// Validate headers only
export function validateHeaders(schema: z.ZodSchema) {
  return validate({ header: schema });
}

/**
 * Get validated data from context
 */
export function getValidatedBody<T>(c: Context): T {
  return c.get('validatedBody');
}

export function getValidatedQuery<T>(c: Context): T {
  return c.get('validatedQuery');
}

export function getValidatedParams<T>(c: Context): T {
  return c.get('validatedParam');
}

export function getValidatedHeaders<T>(c: Context): T {
  return c.get('validatedHeaders');
}

/**
 * Custom validation helpers
 */

// Validate file upload
export const fileUploadSchema = z.object({
  filename: z.string().min(1, 'Filename is required'),
  mimetype: z.string().min(1, 'MIME type is required'),
  size: z.number().int().min(1).max(10 * 1024 * 1024), // Max 10MB
});

// Validate image upload
export const imageUploadSchema = fileUploadSchema.extend({
  mimetype: z.string().regex(/^image\/(jpeg|jpg|png|gif|webp)$/, 'Invalid image format'),
});

// Validate audio upload
export const audioUploadSchema = fileUploadSchema.extend({
  mimetype: z.string().regex(/^audio\/(mp3|wav|ogg|m4a)$/, 'Invalid audio format'),
});

// Validate coordinates
export const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

// Validate time range
export const timeRangeSchema = z.object({
  startTime: dateSchema,
  endTime: dateSchema,
}).refine(
  (data) => new Date(data.endTime) > new Date(data.startTime),
  {
    message: 'End time must be after start time',
    path: ['endTime'],
  }
);

// Validate color hex code
export const colorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid color format');

// Validate language code
export const languageSchema = z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/, 'Invalid language code');

// Validate timezone
export const timezoneSchema = z.string().min(1, 'Timezone is required');

/**
 * Sanitization helpers
 */

// Sanitize string (remove HTML tags and trim)
export function sanitizeString(str: string): string {
  return str.replace(/<[^>]*>/g, '').trim();
}

// Sanitize HTML (basic sanitization)
export function sanitizeHTML(html: string): string {
  return html
    .replace(/<script[^>]*>.*?<\/script>/gi, '')
    .replace(/<iframe[^>]*>.*?<\/iframe>/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '');
}

// Normalize email
export function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

// Normalize phone number
export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

export default {
  validate,
  validateBody,
  validateQuery,
  validateParams,
  validateHeaders,
  getValidatedBody,
  getValidatedQuery,
  getValidatedParams,
  getValidatedHeaders,
  // Schemas
  uuidSchema,
  emailSchema,
  passwordSchema,
  phoneSchema,
  urlSchema,
  dateSchema,
  paginationQuerySchema,
  userCreateSchema,
  userUpdateSchema,
  teamCreateSchema,
  teamUpdateSchema,
  teamMemberInviteSchema,
  voiceRoomCreateSchema,
  voiceRoomUpdateSchema,
  voiceRoomJoinSchema,
  breakSessionCreateSchema,
  breakSessionUpdateSchema,
  rtcTokenRequestSchema,
  wsMessageSchema,
  roomIdParamSchema,
  userIdParamSchema,
  teamIdParamSchema,
  sessionIdParamSchema,
  fileUploadSchema,
  imageUploadSchema,
  audioUploadSchema,
  coordinatesSchema,
  timeRangeSchema,
  colorSchema,
  languageSchema,
  timezoneSchema,
  // Sanitization
  sanitizeString,
  sanitizeHTML,
  normalizeEmail,
  normalizePhone,
};