import dotenv from "dotenv";
import path from "path";

// Load environment variables from the root .env file
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

import { createClient } from '@supabase/supabase-js';

interface VoiceRoom {
  id: string;
  sessionId: string;
  byteplusRoomId: string;
  participants: string[];
  isActive: boolean;
  createdAt: Date;
  maxParticipants: number;
}

interface Participant {
  userId: string;
  userName: string;
  joinedAt: Date;
  isMuted: boolean;
  isHost: boolean;
}

export class RoomManager {
  private static instance: RoomManager;
  private supabase;
  private activeRooms: Map<string, VoiceRoom> = new Map();
  private roomParticipants: Map<string, Participant[]> = new Map();
  
  private constructor() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    
    if (!supabaseUrl || !supabaseKey) {
      console.error("Missing Supabase environment variables:");
      console.error("SUPABASE_URL:", supabaseUrl);
      console.error("SUPABASE_SERVICE_ROLE_KEY:", supabaseKey ? "***" : "undefined");
      throw new Error("Supabase configuration is missing");
    }
    
    this.supabase = createClient(supabaseUrl, supabaseKey);
  }
  
  public static getInstance(): RoomManager {
    if (!RoomManager.instance) {
      RoomManager.instance = new RoomManager();
    }
    return RoomManager.instance;
  }
  
  /**
   * Create new voice room for break session
   */
  public async createRoom(sessionId: string, teamId: string, hostUserId: string): Promise<VoiceRoom> {
    const byteplusRoomId = `room_${teamId}_${Date.now()}`;
    
    // Insert to database
    const { data, error } = await this.supabase
      .from('voice_rooms')
      .insert({
        session_id: sessionId,
        byteplus_room_id: byteplusRoomId,
        room_config: {
          audioOnly: true,
          maxParticipants: 8,
          autoJoin: true
        }
      })
      .select()
      .single();
    
    if (error) {
      throw new Error(`Failed to create room: ${error.message}`);
    }
    
    const room: VoiceRoom = {
      id: data.id,
      sessionId,
      byteplusRoomId,
      participants: [hostUserId],
      isActive: true,
      createdAt: new Date(),
      maxParticipants: 8
    };
    
    this.activeRooms.set(room.id, room);
    this.roomParticipants.set(room.id, [{
      userId: hostUserId,
      userName: 'Host', // TODO: Get from user service
      joinedAt: new Date(),
      isMuted: false,
      isHost: true
    }]);
    
    return room;
  }
  
  /**
   * Add participant to room
   */
  public async addParticipant(roomId: string, userId: string, userName: string): Promise<boolean> {
    const room = this.activeRooms.get(roomId);
    if (!room || !room.isActive) {
      return false;
    }
    
    if (room.participants.length >= room.maxParticipants) {
      return false;
    }
    
    if (room.participants.includes(userId)) {
      return true; // Already in room
    }
    
    // Add to database
    await this.supabase
      .from('participants')
      .insert({
        room_id: roomId,
        user_id: userId,
        is_muted: false
      });
    
    // Update memory
    room.participants.push(userId);
    const participants = this.roomParticipants.get(roomId) || [];
    participants.push({
      userId,
      userName,
      joinedAt: new Date(),
      isMuted: false,
      isHost: false
    });
    this.roomParticipants.set(roomId, participants);
    
    return true;
  }
  
  /**
   * Remove participant from room
   */
  public async removeParticipant(roomId: string, userId: string): Promise<void> {
    const room = this.activeRooms.get(roomId);
    if (!room) return;
    
    // Update database
    await this.supabase
      .from('participants')
      .update({ left_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .eq('user_id', userId);
    
    // Update memory
    room.participants = room.participants.filter(id => id !== userId);
    const participants = this.roomParticipants.get(roomId) || [];
    this.roomParticipants.set(roomId, participants.filter(p => p.userId !== userId));
    
    // Close room if empty
    if (room.participants.length === 0) {
      await this.closeRoom(roomId);
    }
  }
  
  /**
   * Close room and cleanup
   */
  public async closeRoom(roomId: string): Promise<void> {
    const room = this.activeRooms.get(roomId);
    if (!room) return;
    
    // Update database
    await this.supabase
      .from('voice_rooms')
      .update({ closed_at: new Date().toISOString() })
      .eq('id', roomId);
    
    // Cleanup memory
    room.isActive = false;
    this.activeRooms.delete(roomId);
    this.roomParticipants.delete(roomId);
  }
  
  /**
   * Get room information
   */
  public getRoom(roomId: string): VoiceRoom | undefined {
    return this.activeRooms.get(roomId);
  }
  
  /**
   * Get room participants
   */
  public getRoomParticipants(roomId: string): Participant[] {
    return this.roomParticipants.get(roomId) || [];
  }
  
  /**
   * Update participant mute status
   */
  public async updateParticipantMute(roomId: string, userId: string, isMuted: boolean): Promise<void> {
    const participants = this.roomParticipants.get(roomId) || [];
    const participant = participants.find(p => p.userId === userId);
    
    if (participant) {
      participant.isMuted = isMuted;
      
      // Update database
      await this.supabase
        .from('participants')
        .update({ is_muted: isMuted })
        .eq('room_id', roomId)
        .eq('user_id', userId);
    }
  }
  
  /**
   * Find room by session ID
   */
  public async findRoomBySessionId(sessionId: string): Promise<VoiceRoom | null> {
    const { data, error } = await this.supabase
      .from('voice_rooms')
      .select('*')
      .eq('session_id', sessionId)
      .is('closed_at', null)
      .single();
    
    if (error || !data) {
      return null;
    }
    
    // Check if room exists in memory
    const room = this.activeRooms.get(data.id);
    if (room) {
      return room;
    }
    
    // Reconstruct room from database
    const reconstructedRoom: VoiceRoom = {
      id: data.id,
      sessionId: data.session_id,
      byteplusRoomId: data.byteplus_room_id,
      participants: [],
      isActive: !data.closed_at,
      createdAt: new Date(data.created_at),
      maxParticipants: data.room_config?.maxParticipants || 8
    };
    
    // Get participants
    const { data: participantsData } = await this.supabase
      .from('participants')
      .select('*')
      .eq('room_id', data.id)
      .is('left_at', null);
    
    if (participantsData) {
      reconstructedRoom.participants = participantsData.map(p => p.user_id);
      this.roomParticipants.set(data.id, participantsData.map(p => ({
        userId: p.user_id,
        userName: p.user_id, // TODO: Get actual username
        joinedAt: new Date(p.joined_at),
        isMuted: p.is_muted,
        isHost: false // TODO: Determine host
      })));
    }
    
    this.activeRooms.set(data.id, reconstructedRoom);
    return reconstructedRoom;
  }
}

// Export singleton instance
export const roomManager = RoomManager.getInstance();