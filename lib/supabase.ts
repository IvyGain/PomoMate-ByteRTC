import { createClient } from '@supabase/supabase-js';

// Supabase configuration
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

// Client for frontend (uses anon key)
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

// Admin client for backend (uses service role key)
export const supabaseAdmin = supabaseServiceRoleKey 
  ? createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })
  : null;

// Database types
export interface VoiceRoom {
  id: string;
  room_id: string;
  session_id: string;
  status: 'active' | 'ended' | 'cancelled';
  participants: string[];
  max_participants: number;
  created_at: string;
  updated_at: string;
}

export interface VoiceParticipant {
  id: string;
  room_id: string;
  user_id: string;
  status: 'joined' | 'left' | 'muted' | 'speaking';
  joined_at: string;
  left_at?: string;
  is_muted: boolean;
  audio_stats?: {
    volume?: number;
    quality?: string;
  };
}

export interface BreakSession {
  id: string;
  team_id: string;
  created_by: string;
  duration_seconds: number;
  started_at: string;
  ended_at?: string;
  status: 'active' | 'ended' | 'cancelled';
}

// Helper functions for database operations
export const dbHelpers = {
  // Voice rooms
  async createVoiceRoom(roomData: Omit<VoiceRoom, 'id' | 'created_at' | 'updated_at'>) {
    const { data, error } = await supabase
      .from('voice_rooms')
      .insert(roomData)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async getVoiceRoom(roomId: string) {
    const { data, error } = await supabase
      .from('voice_rooms')
      .select('*')
      .eq('room_id', roomId)
      .single();
    
    if (error) throw error;
    return data;
  },

  async updateVoiceRoom(roomId: string, updates: Partial<VoiceRoom>) {
    const { data, error } = await supabase
      .from('voice_rooms')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Voice participants
  async addParticipant(participantData: Omit<VoiceParticipant, 'id' | 'joined_at'>) {
    const { data, error } = await supabase
      .from('voice_participants')
      .insert({
        ...participantData,
        joined_at: new Date().toISOString(),
      })
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async updateParticipant(participantId: string, updates: Partial<VoiceParticipant>) {
    const { data, error } = await supabase
      .from('voice_participants')
      .update(updates)
      .eq('id', participantId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async removeParticipant(roomId: string, userId: string) {
    const { data, error } = await supabase
      .from('voice_participants')
      .update({
        status: 'left',
        left_at: new Date().toISOString(),
      })
      .eq('room_id', roomId)
      .eq('user_id', userId)
      .eq('status', 'joined')
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async getRoomParticipants(roomId: string) {
    const { data, error } = await supabase
      .from('voice_participants')
      .select('*')
      .eq('room_id', roomId)
      .eq('status', 'joined');
    
    if (error) throw error;
    return data;
  },

  // Break sessions
  async createBreakSession(sessionData: Omit<BreakSession, 'id' | 'started_at'>) {
    const { data, error } = await supabase
      .from('break_sessions')
      .insert({
        ...sessionData,
        started_at: new Date().toISOString(),
      })
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async endBreakSession(sessionId: string) {
    const { data, error } = await supabase
      .from('break_sessions')
      .update({
        status: 'ended',
        ended_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },
};

// Realtime subscriptions
export const realtimeHelpers = {
  subscribeToRoom(roomId: string, callback: (payload: any) => void) {
    return supabase
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'voice_participants',
          filter: `room_id=eq.${roomId}`,
        },
        callback
      )
      .subscribe();
  },

  subscribeToRoomUpdates(roomId: string, callback: (payload: any) => void) {
    return supabase
      .channel(`room_updates:${roomId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'voice_rooms',
          filter: `room_id=eq.${roomId}`,
        },
        callback
      )
      .subscribe();
  },

  unsubscribe(subscription: any) {
    return supabase.removeChannel(subscription);
  },
};