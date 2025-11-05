import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

export interface UserProfile {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

interface ProfileState {
  profile: UserProfile | null;
  isLoading: boolean;
  error: string | null;
  
  // Actions
  loadProfile: (uid: string) => Promise<void>;
  updateProfile: (updates: Partial<Pick<UserProfile, 'displayName' | 'userId' | 'avatarUrl'>>) => Promise<void>;
  uploadAvatar: (imageUri: string) => Promise<string>;
  clearProfile: () => void;
}

export const useProfileStore = create<ProfileState>((set, get) => ({
  profile: null,
  isLoading: false,
  error: null,

  loadProfile: async (uid: string) => {
    set({ isLoading: true, error: null });
    
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', uid)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          // Profile doesn't exist, create one
          const { data: authUser } = await supabase.auth.getUser();
          if (authUser.user) {
            const newProfile = {
              id: uid,
              userId: `user_${Date.now()}`,
              displayName: authUser.user.user_metadata?.full_name || authUser.user.email?.split('@')[0] || 'ユーザー',
              email: authUser.user.email || '',
              avatarUrl: authUser.user.user_metadata?.avatar_url || null,
            };

            const { data: createdProfile, error: createError } = await supabase
              .from('user_profiles')
              .insert(newProfile)
              .select()
              .single();

            if (createError) throw createError;
            set({ profile: createdProfile, isLoading: false });
          } else {
            throw new Error('User not authenticated');
          }
        } else {
          throw error;
        }
      } else {
        set({ profile: data, isLoading: false });
      }
    } catch (error) {
      console.error('Load profile error:', error);
      set({ 
        error: error instanceof Error ? error.message : 'プロフィールの読み込みに失敗しました',
        isLoading: false 
      });
    }
  },

  updateProfile: async (updates) => {
    const { profile } = get();
    if (!profile) throw new Error('Profile not loaded');

    set({ isLoading: true, error: null });

    try {
      // Check if userId is being changed and if it's already taken
      if (updates.userId && updates.userId !== profile.userId) {
        const { data: existingProfile } = await supabase
          .from('user_profiles')
          .select('id')
          .eq('userId', updates.userId)
          .neq('id', profile.id)
          .single();

        if (existingProfile) {
          throw new Error('このユーザーIDは既に使用されています');
        }
      }

      const { data, error } = await supabase
        .from('user_profiles')
        .update({
          ...updates,
          updatedAt: new Date().toISOString(),
        })
        .eq('id', profile.id)
        .select()
        .single();

      if (error) throw error;

      set({ profile: data, isLoading: false });
    } catch (error) {
      console.error('Update profile error:', error);
      set({ 
        error: error instanceof Error ? error.message : 'プロフィールの更新に失敗しました',
        isLoading: false 
      });
      throw error;
    }
  },

  uploadAvatar: async (imageUri: string) => {
    const { profile } = get();
    if (!profile) throw new Error('Profile not loaded');

    try {
      // Convert image URI to blob
      const response = await fetch(imageUri);
      const blob = await response.blob();
      
      // Generate unique filename
      const fileExt = imageUri.split('.').pop() || 'jpg';
      const fileName = `${profile.id}_${Date.now()}.${fileExt}`;
      const filePath = `avatars/${fileName}`;

      // Upload to Supabase Storage
      const { data, error } = await supabase.storage
        .from('user-avatars')
        .upload(filePath, blob, {
          cacheControl: '3600',
          upsert: false,
        });

      if (error) throw error;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('user-avatars')
        .getPublicUrl(data.path);

      return publicUrl;
    } catch (error) {
      console.error('Upload avatar error:', error);
      throw new Error('アバター画像のアップロードに失敗しました');
    }
  },

  clearProfile: () => {
    set({ profile: null, isLoading: false, error: null });
  },
}));