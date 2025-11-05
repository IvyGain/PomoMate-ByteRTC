import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

/**
 * Firebase Admin SDK Configuration
 * 
 * This module initializes Firebase Admin SDK for server-side operations
 * including user authentication verification and Firestore access.
 */

// Firebase Admin configuration interface
interface FirebaseConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

/**
 * Get Firebase configuration from environment variables
 */
function getFirebaseConfig(): FirebaseConfig {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  // For development/mock environment, use default values
  if (!projectId || !clientEmail || !privateKey) {
    console.warn('Firebase configuration not found, using mock values for development');
    return {
      projectId: 'mock-project-id',
      clientEmail: 'mock@example.com',
      privateKey: '-----BEGIN PRIVATE KEY-----\nMOCK_PRIVATE_KEY\n-----END PRIVATE KEY-----',
    };
  }

  return {
    projectId,
    clientEmail,
    privateKey: privateKey.replace(/\\n/g, '\n'), // Handle escaped newlines
  };
}

/**
 * Initialize Firebase Admin SDK
 */
function initializeFirebaseAdmin() {
  // Check if Firebase app is already initialized
  if (getApps().length > 0) {
    console.log('Firebase Admin SDK already initialized');
    return;
  }

  try {
    const config = getFirebaseConfig();
    
    // Initialize Firebase Admin with service account credentials
    initializeApp({
      credential: cert({
        projectId: config.projectId,
        clientEmail: config.clientEmail,
        privateKey: config.privateKey,
      }),
      projectId: config.projectId,
    });

    console.log('Firebase Admin SDK initialized successfully');
  } catch (error) {
    console.warn('Failed to initialize Firebase Admin SDK (using mock configuration):', error instanceof Error ? error.message : String(error));
    // In development, we can continue without Firebase
    // Initialize with minimal configuration for development
    try {
      initializeApp({
        projectId: 'mock-project-id',
      });
      console.log('Firebase Admin SDK initialized with mock configuration');
    } catch (mockError) {
      console.error('Failed to initialize Firebase even with mock configuration:', mockError);
    }
  }
}

// Initialize Firebase Admin SDK
initializeFirebaseAdmin();

// Export Firebase services
export const auth = getAuth();
export const firestore = getFirestore();

/**
 * Verify Firebase ID token
 * @param idToken - Firebase ID token from client
 * @returns Decoded token with user information
 */
export async function verifyIdToken(idToken: string) {
  // In development/mock environment, return a mock decoded token
  if (process.env.NODE_ENV !== 'production' && process.env.FIREBASE_PROJECT_ID === undefined) {
    console.log('Using mock token verification for development');
    return {
      uid: 'mock-user-id',
      email: 'mock@example.com',
      email_verified: true,
      name: 'Mock User',
      picture: 'https://example.com/mock-avatar.jpg',
      customClaims: {},
    };
  }

  try {
    const decodedToken = await auth.verifyIdToken(idToken);
    return decodedToken;
  } catch (error) {
    console.error('Error verifying ID token:', error);
    throw new Error('Invalid or expired token');
  }
}

/**
 * Get user by UID
 * @param uid - User UID
 * @returns User record
 */
export async function getUserByUid(uid: string) {
  // In development/mock environment, return a mock user record
  if (process.env.NODE_ENV !== 'production' && process.env.FIREBASE_PROJECT_ID === undefined) {
    console.log('Using mock user record for development');
    return {
      uid: uid,
      email: 'mock@example.com',
      emailVerified: true,
      displayName: 'Mock User',
      photoURL: 'https://example.com/mock-avatar.jpg',
      customClaims: {},
    };
  }

  try {
    const userRecord = await auth.getUser(uid);
    return userRecord;
  } catch (error) {
    console.error('Error getting user by UID:', error);
    throw new Error('User not found');
  }
}

/**
 * Create custom token for user
 * @param uid - User UID
 * @param additionalClaims - Additional claims to include in token
 * @returns Custom token
 */
export async function createCustomToken(uid: string, additionalClaims?: object) {
  try {
    const customToken = await auth.createCustomToken(uid, additionalClaims);
    return customToken;
  } catch (error) {
    console.error('Error creating custom token:', error);
    throw new Error('Failed to create custom token');
  }
}

export default {
  auth,
  firestore,
  verifyIdToken,
  getUserByUid,
  createCustomToken,
};