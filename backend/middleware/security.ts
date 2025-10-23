import { Context, Next } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';

/**
 * Security Middleware
 * 
 * This module provides comprehensive security middleware for the application,
 * including CORS, security headers, CSP, and other security best practices.
 */

// Security configuration interface
interface SecurityConfig {
  cors?: {
    origin?: string | string[] | ((origin: string) => boolean);
    credentials?: boolean;
    allowedHeaders?: string[];
    exposedHeaders?: string[];
    maxAge?: number;
  };
  csp?: {
    defaultSrc?: string[];
    scriptSrc?: string[];
    styleSrc?: string[];
    imgSrc?: string[];
    connectSrc?: string[];
    fontSrc?: string[];
    objectSrc?: string[];
    mediaSrc?: string[];
    frameSrc?: string[];
    workerSrc?: string[];
    manifestSrc?: string[];
    baseUri?: string[];
    formAction?: string[];
    frameAncestors?: string[];
    upgradeInsecureRequests?: boolean;
    blockAllMixedContent?: boolean;
  };
  hsts?: {
    maxAge?: number;
    includeSubDomains?: boolean;
    preload?: boolean;
  };
  noSniff?: boolean;
  xssProtection?: boolean;
  referrerPolicy?: string;
  permissionsPolicy?: Record<string, string[]>;
}

/**
 * Default security configuration
 */
const defaultSecurityConfig: SecurityConfig = {
  cors: {
    origin: process.env.NODE_ENV === 'production' 
      ? ['https://your-app-domain.com'] 
      : ['http://localhost:3000', 'http://localhost:8081', 'exp://localhost:8081'],
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'Cache-Control',
      'X-File-Name',
    ],
    exposedHeaders: [
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
    ],
    maxAge: 86400, // 24 hours
  },
  csp: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    imgSrc: ["'self'", 'data:', 'https:', 'blob:'],
    connectSrc: [
      "'self'",
      'https://api.byteplus.com',
      'wss://rtc-sg.byteplus.com',
      'https://zvwqkgxbdnrrrgvmofjh.supabase.co',
      'wss://zvwqkgxbdnrrrgvmofjh.supabase.co',
      'https://firebase.googleapis.com',
      'https://firestore.googleapis.com',
    ],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'],
    objectSrc: ["'none'"],
    mediaSrc: ["'self'", 'blob:'],
    frameSrc: ["'none'"],
    workerSrc: ["'self'", 'blob:'],
    manifestSrc: ["'self'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    upgradeInsecureRequests: process.env.NODE_ENV === 'production',
    blockAllMixedContent: process.env.NODE_ENV === 'production',
  },
  hsts: {
    maxAge: 31536000, // 1 year
    includeSubDomains: true,
    preload: true,
  },
  noSniff: true,
  xssProtection: true,
  referrerPolicy: 'strict-origin-when-cross-origin',
  permissionsPolicy: {
    camera: ['self'],
    microphone: ['self'],
    geolocation: [],
    payment: [],
    usb: [],
    magnetometer: [],
    gyroscope: [],
    accelerometer: [],
  },
};

/**
 * Generate Content Security Policy header value
 */
function generateCSPHeader(csp: SecurityConfig['csp']): string {
  if (!csp) return '';

  const directives: string[] = [];

  // Add each directive
  Object.entries(csp).forEach(([key, value]) => {
    if (key === 'upgradeInsecureRequests' && value) {
      directives.push('upgrade-insecure-requests');
    } else if (key === 'blockAllMixedContent' && value) {
      directives.push('block-all-mixed-content');
    } else if (Array.isArray(value) && value.length > 0) {
      const directive = key.replace(/([A-Z])/g, '-$1').toLowerCase();
      directives.push(`${directive} ${value.join(' ')}`);
    }
  });

  return directives.join('; ');
}

/**
 * Generate Permissions Policy header value
 */
function generatePermissionsPolicyHeader(policy: Record<string, string[]>): string {
  const directives = Object.entries(policy).map(([feature, allowlist]) => {
    if (allowlist.length === 0) {
      return `${feature}=()`;
    }
    const origins = allowlist.map(origin => 
      origin === 'self' ? 'self' : `"${origin}"`
    ).join(' ');
    return `${feature}=(${origins})`;
  });

  return directives.join(', ');
}

/**
 * CORS middleware with security configuration
 */
export function corsMiddleware(config: SecurityConfig['cors'] = {}) {
  const corsConfig = { ...defaultSecurityConfig.cors, ...config };
  
  return cors({
    origin: corsConfig.origin,
    credentials: corsConfig.credentials,
    allowHeaders: corsConfig.allowedHeaders,
    exposeHeaders: corsConfig.exposedHeaders,
    maxAge: corsConfig.maxAge,
  });
}

/**
 * Security headers middleware
 */
export function securityHeadersMiddleware(config: SecurityConfig = {}) {
  const securityConfig = { 
    ...defaultSecurityConfig, 
    ...config,
    cors: { ...defaultSecurityConfig.cors, ...config.cors },
    csp: { ...defaultSecurityConfig.csp, ...config.csp },
    hsts: { ...defaultSecurityConfig.hsts, ...config.hsts },
  };

  return async (c: Context, next: Next) => {
    await next();

    // Content Security Policy
    if (securityConfig.csp) {
      const cspHeader = generateCSPHeader(securityConfig.csp);
      if (cspHeader) {
        c.header('Content-Security-Policy', cspHeader);
      }
    }

    // HTTP Strict Transport Security
    if (securityConfig.hsts && process.env.NODE_ENV === 'production') {
      const { maxAge, includeSubDomains, preload } = securityConfig.hsts;
      let hstsValue = `max-age=${maxAge}`;
      if (includeSubDomains) hstsValue += '; includeSubDomains';
      if (preload) hstsValue += '; preload';
      c.header('Strict-Transport-Security', hstsValue);
    }

    // X-Content-Type-Options
    if (securityConfig.noSniff) {
      c.header('X-Content-Type-Options', 'nosniff');
    }

    // X-XSS-Protection
    if (securityConfig.xssProtection) {
      c.header('X-XSS-Protection', '1; mode=block');
    }

    // Referrer Policy
    if (securityConfig.referrerPolicy) {
      c.header('Referrer-Policy', securityConfig.referrerPolicy);
    }

    // Permissions Policy
    if (securityConfig.permissionsPolicy) {
      const permissionsHeader = generatePermissionsPolicyHeader(securityConfig.permissionsPolicy);
      if (permissionsHeader) {
        c.header('Permissions-Policy', permissionsHeader);
      }
    }

    // Additional security headers
    c.header('X-Frame-Options', 'DENY');
    c.header('X-Permitted-Cross-Domain-Policies', 'none');
    c.header('Cross-Origin-Embedder-Policy', 'require-corp');
    c.header('Cross-Origin-Opener-Policy', 'same-origin');
    c.header('Cross-Origin-Resource-Policy', 'cross-origin');
  };
}

/**
 * Comprehensive security middleware that combines CORS and security headers
 */
export function securityMiddleware(config: SecurityConfig = {}) {
  return async (c: Context, next: Next) => {
    // Apply CORS
    const corsHandler = corsMiddleware(config.cors);
    await corsHandler(c, async () => {
      // Apply security headers
      const securityHandler = securityHeadersMiddleware(config);
      await securityHandler(c, next);
    });
  };
}

/**
 * Development security middleware (more permissive)
 */
export const developmentSecurity = securityMiddleware({
  cors: {
    origin: true, // Allow all origins in development
    credentials: true,
  },
  csp: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'https:', 'blob:'],
    connectSrc: ["'self'", 'ws:', 'wss:', 'http:', 'https:'],
  },
});

/**
 * Production security middleware (strict)
 */
export const productionSecurity = securityMiddleware(defaultSecurityConfig);

/**
 * API-specific security middleware
 */
export const apiSecurity = securityMiddleware({
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
    ],
  },
  csp: {
    defaultSrc: ["'none'"],
    connectSrc: ["'self'"],
  },
});

/**
 * WebSocket security middleware
 */
export function wsSecurityMiddleware() {
  return async (c: Context, next: Next) => {
    // Validate WebSocket upgrade request
    const upgrade = c.req.header('upgrade');
    const connection = c.req.header('connection');
    
    if (upgrade?.toLowerCase() !== 'websocket' || 
        !connection?.toLowerCase().includes('upgrade')) {
      throw new Error('Invalid WebSocket upgrade request');
    }

    // Validate origin for WebSocket connections
    const origin = c.req.header('origin');
    const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'];
    
    if (origin && !allowedOrigins.includes(origin)) {
      throw new Error('WebSocket connection from unauthorized origin');
    }

    await next();
  };
}

export default {
  securityMiddleware,
  corsMiddleware,
  securityHeadersMiddleware,
  developmentSecurity,
  productionSecurity,
  apiSecurity,
  wsSecurityMiddleware,
}