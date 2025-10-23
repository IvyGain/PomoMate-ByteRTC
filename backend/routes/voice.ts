import { Hono } from 'hono';
import { rtcTokenService } from '../services/rtc-token';
import { roomManager } from '../services/room-manager';
import { z } from 'zod';

const voice = new Hono();

// Validation schemas
const startSessionSchema = z.object({
  teamId: z.string(),
  userId: z.string(),
  breakDuration: z.number().min(60).max(1800) // 1-30 minutes
});

const tokenRequestSchema = z.object({
  roomId: z.string(),
  userId: z.string(),
  role: z.enum(['host', 'guest']).default('guest')
});

const endSessionSchema = z.object({
  sessionId: z.string(),
  userId: z.string()
});

const joinRoomSchema = z.object({
  userId: z.string(),
  userName: z.string().optional()
});

const leaveRoomSchema = z.object({
  userId: z.string()
});

/**
 * POST /api/voice/session/start
 * Start break session and create voice room
 */
voice.post('/session/start', async (c) => {
  try {
    const body = await c.req.json();
    const { teamId, userId, breakDuration } = startSessionSchema.parse(body);
    
    // TODO: Validate user authentication
    // TODO: Check team membership
    
    // Create session ID
    const sessionId = `session_${teamId}_${Date.now()}`;
    
    // Create voice room
    const room = await roomManager.createRoom(sessionId, teamId, userId);
    
    // TODO: Send notifications to team members
    
    return c.json({
      success: true,
      data: {
        sessionId,
        roomId: room.id,
        byteplusRoomId: room.byteplusRoomId,
        participants: room.participants,
        expiresAt: new Date(Date.now() + breakDuration * 1000).toISOString()
      }
    });
    
  } catch (error) {
    console.error('Failed to start session:', error);
    return c.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

/**
 * POST /api/voice/rtc/token
 * Generate BytePlus RTC token for room access
 */
voice.post('/rtc/token', async (c) => {
  try {
    const body = await c.req.json();
    const { roomId, userId, role } = tokenRequestSchema.parse(body);
    
    // TODO: Validate user authentication
    // TODO: Check room access permissions
    
    const room = roomManager.getRoom(roomId);
    if (!room || !room.isActive) {
      return c.json({
        success: false,
        error: 'Room not found or inactive'
      }, 404);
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
    
    return c.json({
      success: true,
      data: {
        token,
        roomId: room.byteplusRoomId,
        serverUrl: `wss://rtc-${process.env.BYTEPLUS_REGION}.byteplusapi.com`,
        expireTime: Math.floor(Date.now() / 1000) + 3600
      }
    });
    
  } catch (error) {
    console.error('Failed to generate token:', error);
    return c.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

/**
 * POST /api/voice/session/end
 * End break session and close voice room
 */
voice.post('/session/end', async (c) => {
  try {
    const body = await c.req.json();
    const { sessionId, userId } = endSessionSchema.parse(body);
    
    // TODO: Validate user authentication
    // TODO: Check session ownership or team membership
    
    // Find room by session ID
    const room = await roomManager.findRoomBySessionId(sessionId);
    if (room) {
      await roomManager.closeRoom(room.id);
    }
    
    return c.json({
      success: true,
      data: {
        sessionId,
        endedAt: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Failed to end session:', error);
    return c.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

/**
 * POST /api/voice/room/:roomId/join
 * Join voice room
 */
voice.post('/room/:roomId/join', async (c) => {
  try {
    const roomId = c.req.param('roomId');
    const body = await c.req.json();
    const { userId, userName } = joinRoomSchema.parse(body);
    
    // TODO: Validate user authentication
    
    const success = await roomManager.addParticipant(roomId, userId, userName || userId);
    
    if (!success) {
      return c.json({
        success: false,
        error: 'Failed to join room - room may be full or inactive'
      }, 400);
    }
    
    return c.json({
      success: true,
      data: {
        roomId,
        userId,
        joinedAt: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Failed to join room:', error);
    return c.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

/**
 * POST /api/voice/room/:roomId/leave
 * Leave voice room
 */
voice.post('/room/:roomId/leave', async (c) => {
  try {
    const roomId = c.req.param('roomId');
    const body = await c.req.json();
    const { userId } = leaveRoomSchema.parse(body);
    
    // TODO: Validate user authentication
    
    await roomManager.removeParticipant(roomId, userId);
    
    return c.json({
      success: true,
      data: {
        roomId,
        userId,
        leftAt: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Failed to leave room:', error);
    return c.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

/**
 * GET /api/voice/room/:roomId/status
 * Get room status and participants
 */
voice.get('/room/:roomId/status', async (c) => {
  try {
    const roomId = c.req.param('roomId');
    
    const room = roomManager.getRoom(roomId);
    if (!room) {
      return c.json({
        success: false,
        error: 'Room not found'
      }, 404);
    }
    
    const participants = roomManager.getRoomParticipants(roomId);
    
    return c.json({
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
    });
    
  } catch (error) {
    console.error('Failed to get room status:', error);
    return c.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

/**
 * POST /api/voice/room/:roomId/mute
 * Toggle participant mute status
 */
voice.post('/room/:roomId/mute', async (c) => {
  try {
    const roomId = c.req.param('roomId');
    const body = await c.req.json();
    const { userId, isMuted } = z.object({
      userId: z.string(),
      isMuted: z.boolean()
    }).parse(body);
    
    // TODO: Validate user authentication
    
    await roomManager.updateParticipantMute(roomId, userId, isMuted);
    
    return c.json({
      success: true,
      data: {
        roomId,
        userId,
        isMuted,
        updatedAt: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error('Failed to update mute status:', error);
    return c.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

export { voice };