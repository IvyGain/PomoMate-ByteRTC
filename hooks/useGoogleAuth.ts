import { useEffect, useCallback } from 'react';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import { 
  signInWithCredential, 
  GoogleAuthProvider
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { AuthUser } from '@/services/authService';

// Complete the auth session for web
WebBrowser.maybeCompleteAuthSession();

export const useGoogleAuth = () => {
  const [request, response, promptAsync] = Google.useAuthRequest({
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    scopes: ['profile', 'email'],
    redirectUri: makeRedirectUri({
      scheme: 'pomomate',
      path: 'auth',
    }),
  });

  const mapFirebaseUser = (firebaseUser: any): AuthUser => {
    return {
      id: firebaseUser.uid,
      email: firebaseUser.email || '',
      displayName: firebaseUser.displayName || firebaseUser.email || 'Unknown User',
      photoURL: firebaseUser.photoURL || undefined,
      createdAt: firebaseUser.metadata.creationTime || new Date().toISOString(),
    };
  };

  const signInWithGoogle = useCallback(async (): Promise<AuthUser> => {
    if (!request) {
      throw new Error('Google auth request not ready');
    }

    try {
      // Prompt for authentication
      const result = await promptAsync();

      if (result.type !== 'success') {
        throw new Error('Google authentication was cancelled or failed');
      }

      const { id_token, access_token } = result.params;

      if (!id_token) {
        throw new Error('No ID token received from Google');
      }

      // Create Firebase credential
      const credential = GoogleAuthProvider.credential(id_token, access_token);

      // Sign in with Firebase
      const userCredential = await signInWithCredential(auth, credential);
      
      return mapFirebaseUser(userCredential.user);
    } catch (error) {
      console.error('Google sign-in error:', error);
      throw error;
    }
  }, [request, promptAsync]);

  return {
    signInWithGoogle,
    isReady: !!request,
  };
};