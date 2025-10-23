import { Context, Next } from 'hono';
import { HTTPException } from 'hono/http-exception';

/**
 * Rate Limiter Middleware
 * 
 * This middleware implements rate limiting for API endpoints to prevent abuse
 * and ensure fair usage. It supports both IP-based and user-based rate limiting.
 */

// Rate limit configuration interface
interface RateLimitConfig {
  windowMs: number;        // Time window in milliseconds
  maxRequests: number;     // Maximum requests per window
  keyGenerator?: (c: Context) => string;  // Custom key generator
  skipSuccessfulRequests?: boolean;       // Skip counting successful requests
  skipFailedRequests?: boolean;           // Skip counting failed requests
  message?: string;        // Custom error message
}

// Rate limit store interface
interface RateLimitStore {
  get(key: string): Promise<number | null>;
  set(key: string, value: number, ttl: number): Promise<void>;
  increment(key: string, ttl: number): Promise<number>;
  reset(key: string): Promise<void>;
}

// In-memory rate limit store implementation
class MemoryStore implements RateLimitStore {
  private store = new Map<string, { count: number; resetTime: number }>();

  async get(key: string): Promise<number | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    
    if (Date.now() > entry.resetTime) {
      this.store.delete(key);
      return null;
    }
    
    return entry.count;
  }

  async set(key: string, value: number, ttl: number): Promise<void> {
    this.store.set(key, {
      count: value,
      resetTime: Date.now() + ttl,
    });
  }

  async increment(key: string, ttl: number): Promise<number> {
    const entry = this.store.get(key);
    const now = Date.now();
    
    if (!entry || now > entry.resetTime) {
      const newEntry = { count: 1, resetTime: now + ttl };
      this.store.set(key, newEntry);
      return 1;
    }
    
    entry.count++;
    return entry.count;
  }

  async reset(key: string): Promise<void> {
    this.store.delete(key);
  }

  // Cleanup expired entries
  cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now > entry.resetTime) {
        this.store.delete(key);
      }
    }
  }
}

// Global store instance
const defaultStore = new MemoryStore();

// Cleanup expired entries every 5 minutes
setInterval(() => {
  defaultStore.cleanup();
}, 5 * 60 * 1000);

/**
 * Default key generator based on IP address
 */
function defaultKeyGenerator(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0].trim() : 
             c.req.header('x-real-ip') || 
             'unknown';
  return `ip:${ip}`;
}

/**
 * User-based key generator
 */
function userKeyGenerator(c: Context): string {
  const user = c.get('user');
  if (user?.uid) {
    return `user:${user.uid}`;
  }
  return defaultKeyGenerator(c);
}

/**
 * Rate limiter middleware factory
 */
export function rateLimiter(config: RateLimitConfig, store: RateLimitStore = defaultStore) {
  const {
    windowMs,
    maxRequests,
    keyGenerator = defaultKeyGenerator,
    skipSuccessfulRequests = false,
    skipFailedRequests = false,
    message = 'Too many requests, please try again later.',
  } = config;

  return async (c: Context, next: Next) => {
    const key = keyGenerator(c);
    
    try {
      // Get current request count
      const currentCount = await store.increment(key, windowMs);
      
      // Check if limit exceeded
      if (currentCount > maxRequests) {
        throw new HTTPException(429, {
          message,
          res: new Response(JSON.stringify({
            error: 'Rate limit exceeded',
            message,
            retryAfter: Math.ceil(windowMs / 1000),
          }), {
            status: 429,
            headers: {
              'Content-Type': 'application/json',
              'Retry-After': Math.ceil(windowMs / 1000).toString(),
              'X-RateLimit-Limit': maxRequests.toString(),
              'X-RateLimit-Remaining': Math.max(0, maxRequests - currentCount).toString(),
              'X-RateLimit-Reset': new Date(Date.now() + windowMs).toISOString(),
            },
          }),
        });
      }

      // Add rate limit headers
      c.header('X-RateLimit-Limit', maxRequests.toString());
      c.header('X-RateLimit-Remaining', Math.max(0, maxRequests - currentCount).toString());
      c.header('X-RateLimit-Reset', new Date(Date.now() + windowMs).toISOString());

      await next();

      // Handle skip options
      const shouldSkip = (skipSuccessfulRequests && c.res.status < 400) ||
                        (skipFailedRequests && c.res.status >= 400);

      if (shouldSkip) {
        // Decrement counter if we should skip this request
        const newCount = Math.max(0, currentCount - 1);
        await store.set(key, newCount, windowMs);
      }

    } catch (error) {
      if (error instanceof HTTPException) {
        throw error;
      }
      
      console.error('Rate limiter error:', error);
      // Continue without rate limiting on store errors
      await next();
    }
  };
}

/**
 * Predefined rate limiters for common use cases
 */

// General API rate limiter (100 requests per 15 minutes)
export const apiRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 100,
  message: 'Too many API requests, please try again later.',
});

// Strict rate limiter for sensitive endpoints (10 requests per 15 minutes)
export const strictRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 10,
  message: 'Too many requests to this endpoint, please try again later.',
});

// Authentication rate limiter (5 attempts per 15 minutes)
export const authRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 5,
  message: 'Too many authentication attempts, please try again later.',
  skipSuccessfulRequests: true, // Only count failed attempts
});

// User-based rate limiter (200 requests per hour per user)
export const userRateLimit = rateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 200,
  keyGenerator: userKeyGenerator,
  message: 'You have exceeded your hourly request limit.',
});

// WebSocket connection rate limiter (10 connections per minute)
export const wsConnectionRateLimit = rateLimiter({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 10,
  message: 'Too many WebSocket connection attempts.',
});

// Voice room creation rate limiter (5 rooms per hour per user)
export const roomCreationRateLimit = rateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 5,
  keyGenerator: userKeyGenerator,
  message: 'You have reached the maximum number of rooms you can create per hour.',
});

/**
 * Create a custom rate limiter with user-specific limits
 */
export function createUserRateLimit(maxRequests: number, windowMs: number, message?: string) {
  return rateLimiter({
    windowMs,
    maxRequests,
    keyGenerator: userKeyGenerator,
    message: message || `You have exceeded your request limit of ${maxRequests} requests per ${Math.ceil(windowMs / 60000)} minutes.`,
  });
}

/**
 * Create a custom rate limiter with IP-specific limits
 */
export function createIPRateLimit(maxRequests: number, windowMs: number, message?: string) {
  return rateLimiter({
    windowMs,
    maxRequests,
    keyGenerator: defaultKeyGenerator,
    message: message || `Too many requests from your IP address. Limit: ${maxRequests} requests per ${Math.ceil(windowMs / 60000)} minutes.`,
  });
}

export default {
  rateLimiter,
  apiRateLimit,
  strictRateLimit,
  authRateLimit,
  userRateLimit,
  wsConnectionRateLimit,
  roomCreationRateLimit,
  createUserRateLimit,
  createIPRateLimit,
};