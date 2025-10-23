import { z } from 'zod';
import { createTRPCRouter, publicProcedure } from '../create-context';
import { rtcTokenService } from '../../services/rtc-token';
import { roomManager } from '../../services/room-manager';

// Input validation schemas
const startSessionInput = z.object({
  teamId: z.string(),
  userId: z.string(),
  breakDuration: z.number().min(60).max(1800) // 1-30 minutes
});

const tokenRequestInput = z.object({
  roomId: z.string(),
  userId: z.string(),
  role: z.enum(['host', 'guest']).default('guest')
});

const endSessionInput = z.object({
  sessionId: z.string(),
  userId: z.string()
});

const joinRoomInput = z.object({
  roomId: z.string(),
  userId: z.string(),
  userName: z.string().optional()
});

const leaveRoomInput = z.object({
  roomId: z.string(),
  userId: z.string()
});

const roomStatusInput = z.object({
  roomId: z.string()
});

const muteToggleInput = z.object({
  roomId: z.string(),
  userId: z.string(),
  isMuted: z.boolean()
});

export const voiceRouter = createTRPCRouter({
  /**
   * Start break session and create voice room
   */
  startSession: publicProcedure
    .input(startSessionInput)
    .mutation(async ({ input }) => {
      const { teamId, userId, breakDuration } = input;
      
      try {
        // TODO: Validate user authentication
        // TODO: Check team membership
        
        // Create session ID
        const sessionId = `session_${teamId}_${Date.now()}`;
        
        // Create voice room
        const room = await roomManager.createRoom(sessionId, teamId, userId);
        
        // TODO: Send notifications to team members
        
        return {
          success: true,
          data: {
            sessionId,
            roomId: room.id,
            byteplusRoomId: room.byteplusRoomId,
            participants: room.participants,
            expiresAt: new Date(Date.now() + breakDuration * 1000).toISOString()
          }
        };
        
      } catch (error) {
        console.error('Failed to start session:', error);
        throw new Error(error instanceof Error ? error.message : 'Failed to start session');
      }
    }),

  /**
   * Generate BytePlus RTC token for room access
   */
  generateToken: publicProcedure
    .input(tokenRequestInput)
    .mutation(async ({ input }) => {
      const { roomId, userId, role } = input;
      
      try {
        // TODO: Validate user authentication
        // TODO: Check room access permissions
        
        const room = roomManager.getRoom(roomId);
        if (!room || !room.isActive) {
          throw new Error('Room not found or inactive');
        }
        
        // Generate RTC token
        const token = rtcTokenService.generateToken({
          appId: process.env.BYTEPLUS_APP_ID!,
          appKey: process.env.BYTEPLUS_APP_KEY!,
          secretKey: process.env.BYTEPLUS_SECRET_KEY!,
          roomId: room.byteplusRoomId,
          userId,
          expireTime: 3600 // 1 hour
        });
        
        return {
          success: true,
          data: {
            token,
            roomId: room.byteplusRoomId,
            serverUrl: `wss://rtc-${process.env.BYTEPLUS_REGION}.byteplusapi.com`,
            expireTime: Math.floor(Date.now() / 1000) + 3600
          }
        };
        
      } catch (error) {
        console.error('Failed to generate token:', error);
        throw new Error(error instanceof Error ? error.message : 'Failed to generate token');
      }
    }),

  /**
   * End break session and close voice room
   */
  endSession: publicProcedure
    .input(endSessionInput)
    .mutation(async ({ input }) => {
      const { sessionId, userId } = input;
      
      try {
        // TODO: Validate user authentication
        // TODO: Check session ownership or team membership
        
        // Find room by session ID
        const room = await roomManager.findRoomBySessionId(sessionId);
        if (room) {
          await roomManager.closeRoom(room.id);
        }
        
        return {
          success: true,
          data: {
            sessionId,
            endedAt: new Date().toISOString()
          }
        };
        
      } catch (error) {
        console.error('Failed to end session:', error);
        throw new Error(error instanceof Error ? error.message : 'Failed to end session');
      }
    }),

  /**
   * Join voice room
   */
  joinRoom: publicProcedure
    .input(joinRoomInput)
    .mutation(async ({ input }) => {
      const { roomId, userId, userName } = input;
      
      try {
        // TODO: Validate user authentication
        
        const success = await roomManager.addParticipant(roomId, userId, userName || userId);
        
        if (!success) {
          throw new Error('Failed to join room - room may be full or inactive');
        }
        
        return {
          success: true,
          data: {
            roomId,
            userId,
            joinedAt: new Date().toISOString()
          }
        };
        
      } catch (error) {
        console.error('Failed to join room:', error);
        throw new Error(error instanceof Error ? error.message : 'Failed to join room');
      }
    }),

  /**
   * Leave voice room
   */
  leaveRoom: publicProcedure
    .input(leaveRoomInput)
    .mutation(async ({ input }) => {
      const { roomId, userId } = input;
      
      try {
        // TODO: Validate user authentication
        
        await roomManager.removeParticipant(roomId, userId);
        
        return {
          success: true,
          data: {
            roomId,
            userId,
            leftAt: new Date().toISOString()
          }
        };
        
      } catch (error) {
        console.error('Failed to leave room:', error);
        throw new Error(error instanceof Error ? error.message : 'Failed to leave room');
      }
    }),

  /**
   * Get room status and participants
   */
  getRoomStatus: publicProcedure
    .input(roomStatusInput)
    .query(async ({ input }) => {
      const { roomId } = input;
      
      try {
        const room = roomManager.getRoom(roomId);
        if (!room) {
          throw new Error('Room not found');
        }
        
        const participants = roomManager.getRoomParticipants(roomId);
        
        return {
          success: true,
          data: {
            room: {
              id: room.id,
              isActive: room.isActive,
              participantCount: room.participants.length,
              maxParticipants: room.maxParticipants,
              createdAt: room.createdAt
            },
            participants: participants.map(p => ({
              userId: p.userId,
              userName: p.userName,
              isMuted: p.isMuted,
              isHost: p.isHost,
              joinedAt: p.joinedAt
            }))
          }
        };
        
      } catch (error) {
        console.error('Failed to get room status:', error);
        throw new Error(error instanceof Error ? error.message : 'Failed to get room status');
      }
    }),

  /**
   * Toggle participant mute status
   */
  toggleMute: publicProcedure
    .input(muteToggleInput)
    .mutation(async ({ input }) => {
      const { roomId, userId, isMuted } = input;
      
      try {
        // TODO: Validate user authentication
        
        await roomManager.updateParticipantMute(roomId, userId, isMuted);
        
        return {
          success: true,
          data: {
            roomId,
            userId,
            isMuted,
            updatedAt: new Date().toISOString()
          }
        };
        
      } catch (error) {
        console.error('Failed to update mute status:', error);
        throw new Error(error instanceof Error ? error.message : 'Failed to update mute status');
      }
    }),

  /**
   * Get active rooms for a team
   */
  getActiveRooms: publicProcedure
    .input(z.object({ teamId: z.string() }))
    .query(async ({ input }) => {
      const { teamId } = input;
      
      try {
        // TODO: Validate user authentication and team membership
        
        const rooms = roomManager.getActiveRoomsByTeam(teamId);
        
        return {
          success: true,
          data: {
            rooms: rooms.map(room => ({
              id: room.id,
              sessionId: room.sessionId,
              participantCount: room.participants.length,
              maxParticipants: room.maxParticipants,
              createdAt: room.createdAt,
              hostId: room.hostId
            }))
          }
        };
        
      } catch (error) {
        console.error('Failed to get active rooms:', error);
        throw new Error(error instanceof Error ? error.message : 'Failed to get active rooms');
      }
    })
});