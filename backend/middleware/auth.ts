import { Context, Next } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { verifyIdToken, getUserByUid } from '../config/firebase';

/**
 * Authentication Middleware
 * 
 * This middleware handles JWT authentication using Firebase ID tokens.
 * It verifies the token and attaches user information to the context.
 */

// User information interface
export interface AuthUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  displayName?: string;
  photoURL?: string;
  customClaims?: Record<string, any>;
}

// Extend Hono context to include user information
declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser;
  }
}

/**
 * Extract Bearer token from Authorization header
 * @param authHeader - Authorization header value
 * @returns Extracted token or null
 */
function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) {
    return null;
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return null;
  }

  return parts[1];
}

/**
 * Authentication middleware factory
 * @param options - Configuration options
 * @returns Hono middleware function
 */
export function authMiddleware(options: {
  required?: boolean;
  allowAnonymous?: boolean;
} = {}) {
  const { required = true, allowAnonymous = false } = options;

  return async (c: Context, next: Next) => {
    try {
      const authHeader = c.req.header('Authorization');
      const token = extractBearerToken(authHeader);

      // If no token provided
      if (!token) {
        if (required && !allowAnonymous) {
          throw new HTTPException(401, {
            message: 'Authorization token required',
          });
        }
        
        // Continue without user context if not required
        if (!required) {
          return await next();
        }
      }

      // Verify the Firebase ID token
      if (token) {
        try {
          const decodedToken = await verifyIdToken(token);
          
          // Create user object from decoded token
          const user: AuthUser = {
            uid: decodedToken.uid,
            email: decodedToken.email,
            emailVerified: decodedToken.email_verified || false,
            displayName: decodedToken.name,
            photoURL: decodedToken.picture,
            customClaims: decodedToken.customClaims || {},
          };

          // Attach user to context
          c.set('user', user);
          
          console.log(`Authenticated user: ${user.uid} (${user.email})`);
        } catch (error) {
          console.error('Token verification failed:', error);
          
          if (required) {
            throw new HTTPException(401, {
              message: 'Invalid or expired token',
            });
          }
        }
      }

      await next();
    } catch (error) {
      if (error instanceof HTTPException) {
        throw error;
      }
      
      console.error('Authentication middleware error:', error);
      throw new HTTPException(500, {
        message: 'Internal authentication error',
      });
    }
  };
}

/**
 * Require authentication middleware
 * This is a convenience function for requiring authentication
 */
export const requireAuth = authMiddleware({ required: true });

/**
 * Optional authentication middleware
 * This allows requests to proceed without authentication
 */
export const optionalAuth = authMiddleware({ required: false });

/**
 * Admin authentication middleware
 * Requires authentication and admin role
 */
export function requireAdmin() {
  return async (c: Context, next: Next) => {
    const user = c.get('user');
    
    if (!user) {
      throw new HTTPException(401, {
        message: 'Authentication required',
      });
    }

    // Check for admin role in custom claims
    const isAdmin = user.customClaims?.admin === true || 
                   user.customClaims?.role === 'admin';

    if (!isAdmin) {
      throw new HTTPException(403, {
        message: 'Admin access required',
      });
    }

    await next();
  };
}

/**
 * Team member authentication middleware
 * Requires authentication and team membership
 */
export function requireTeamMember(teamId?: string) {
  return async (c: Context, next: Next) => {
    const user = c.get('user');
    
    if (!user) {
      throw new HTTPException(401, {
        message: 'Authentication required',
      });
    }

    // If teamId is provided, check team membership
    if (teamId) {
      const userTeams = user.customClaims?.teams || [];
      const isMember = userTeams.includes(teamId);

      if (!isMember) {
        throw new HTTPException(403, {
          message: 'Team membership required',
        });
      }
    }

    await next();
  };
}

/**
 * Get current authenticated user from context
 * @param c - Hono context
 * @returns Current user or null
 */
export function getCurrentUser(c: Context): AuthUser | null {
  return c.get('user') || null;
}

/**
 * Require current user (throws if not authenticated)
 * @param c - Hono context
 * @returns Current user
 */
export function requireCurrentUser(c: Context): AuthUser {
  const user = getCurrentUser(c);
  
  if (!user) {
    throw new HTTPException(401, {
      message: 'Authentication required',
    });
  }
  
  return user;
}

export default {
  authMiddleware,
  requireAuth,
  optionalAuth,
  requireAdmin,
  requireTeamMember,
  getCurrentUser,
  requireCurrentUser,
};