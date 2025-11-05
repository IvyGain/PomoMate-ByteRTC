import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authService, AuthUser } from '@/services/authService';

// Re-export AuthUser as User for backward compatibility
export type User = AuthUser;

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  
  // Auth actions
  loginWithGoogle: (signInFunction: () => Promise<AuthUser>) => Promise<void>;
  logout: () => void;
  updateProfile: (data: Partial<User>) => void;
  clearError: () => void;
  initialize: () => void;
  resetPassword: (email: string) => Promise<void>;
  register: (email: string, password: string, displayName?: string) => Promise<void>;
}



export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
      
      initialize: () => {
        // Set up auth state listener
        authService.onAuthStateChanged((user) => {
          set({ 
            user,
            isAuthenticated: !!user,
            isLoading: false
          });
        });
      },
      
      loginWithGoogle: async (signInFunction: () => Promise<AuthUser>) => {
        try {
          set({ isLoading: true, error: null });
          
          const user = await signInFunction();
          
          set({ 
            user, 
            isAuthenticated: true,
            isLoading: false 
          });
          
          return Promise.resolve();
        } catch (error) {
          console.error('[AUTH] Google login error:', error);
          set({ 
            error: error instanceof Error ? error.message : "Google認証中にエラーが発生しました。", 
            isLoading: false 
          });
          return Promise.reject(error);
        }
      },
      
      logout: async () => {
        try {
          await authService.signOut();
          set({ user: null, isAuthenticated: false });
        } catch (error) {
          console.error('[AUTH] Logout error:', error);
          set({ error: error instanceof Error ? error.message : "ログアウト中にエラーが発生しました。" });
        }
      },
      

      updateProfile: (data: Partial<User>) => {
        const { user } = get();
        if (!user) return;
        
        set({ 
          user: { ...user, ...data }
        });
      },
      
      clearError: () => set({ error: null }),

      resetPassword: async (email: string) => {
        try {
          set({ isLoading: true, error: null });
          await authService.resetPassword(email);
          set({ isLoading: false });
        } catch (error) {
          console.error('[AUTH] Reset password error:', error);
          set({ 
            error: error instanceof Error ? error.message : "パスワードリセット中にエラーが発生しました。", 
            isLoading: false 
          });
          throw error;
        }
      },

      register: async (email: string, password: string, displayName?: string) => {
        try {
          set({ isLoading: true, error: null });
          const user = await authService.register(email, password, displayName);
          set({ 
            user, 
            isAuthenticated: true,
            isLoading: false 
          });
        } catch (error) {
          console.error('[AUTH] Registration error:', error);
          set({ 
            error: error instanceof Error ? error.message : "アカウント作成中にエラーが発生しました。", 
            isLoading: false 
          });
          throw error;
        }
      }
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ 
        user: state.user,
        isAuthenticated: state.isAuthenticated
      }),
    }
  )
);