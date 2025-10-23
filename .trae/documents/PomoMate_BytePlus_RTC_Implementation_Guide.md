# PomoMate BytePlus RTC 実装ガイド

## R4: 実行結果（テンプレ実装／雛形コード）

### サーバー実装（Node.js/Hono）

#### 1. 環境変数設定 (.env.example)

```bash
# BytePlus RTC Configuration
BYTEPLUS_APP_ID=your_app_id_here
BYTEPLUS_APP_KEY=your_app_key_here
BYTEPLUS_SECRET_KEY=your_secret_key_here
BYTEPLUS_REGION=ap-southeast-1

# Firebase Configuration
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_API_KEY=your_api_key
FIREBASE_ADMIN_SDK_KEY=your_admin_sdk_key

# Server Configuration
PORT=3000
NODE_ENV=development
JWT_SECRET=your_jwt_secret_here

# Supabase Configuration
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# Notification Configuration
EXPO_PUSH_TOKEN=your_expo_push_token
```

#### 2. 依存関係追加 (package.json)

```json
{
  "dependencies": {
    "@byteplus/rtc-node": "^1.0.0",
    "@supabase/supabase-js": "^2.39.0",
    "firebase-admin": "^12.0.0",
    "ws": "^8.16.0",
    "jsonwebtoken": "^9.0.2",
    "crypto": "^1.0.1",
    "expo-server-sdk": "^3.7.0"
  },
  "devDependencies": {
    "@types/ws": "^8.5.10",
    "@types/jsonwebtoken": "^9.0.5"
  }
}
```

#### 3. BytePlus RTC Token Service (backend/services/rtc-token.ts)

```typescript
import crypto from 'crypto';

interface TokenConfig {
  appId: string;
  appKey: string;
  secretKey: string;
  roomId: string;
  userId: string;
  expireTime?: number; // seconds, default 3600 (1 hour)
}

export class BytePlusRTCTokenService {
  private static instance: BytePlusRTCTokenService;
  
  private constructor() {}
  
  public static getInstance(): BytePlusRTCTokenService {
    if (!BytePlusRTCTokenService.instance) {
      BytePlusRTCTokenService.instance = new BytePlusRTCTokenService();
    }
    return BytePlusRTCTokenService.instance;
  }
  
  /**
   * Generate BytePlus RTC Token
   * @param config Token configuration
   * @returns Generated token string
   */
  public generateToken(config: TokenConfig): string {
    const {
      appId,
      appKey,
      secretKey,
      roomId,
      userId,
      expireTime = 3600
    } = config;
    
    const currentTime = Math.floor(Date.now() / 1000);
    const expTime = currentTime + expireTime;
    
    // Create payload
    const payload = {
      app_id: appId,
      room_id: roomId,
      user_id: userId,
      exp: expTime,
      iat: currentTime
    };
    
    // Create signature
    const header = {
      alg: 'HS256',
      typ: 'JWT'
    };
    
    const encodedHeader = this.base64UrlEncode(JSON.stringify(header));
    const encodedPayload = this.base64UrlEncode(JSON.stringify(payload));
    
    const signature = crypto
      .createHmac('sha256', secretKey)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest('base64url');
    
    return `${encodedHeader}.${encodedPayload}.${signature}`;
  }
  
  /**
   * Validate token expiration
   * @param token JWT token
   * @returns boolean
   */
  public isTokenValid(token: string): boolean {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return false;
      
      const payload = JSON.parse(this.base64UrlDecode(parts[1]));
      const currentTime = Math.floor(Date.now() / 1000);
      
      return payload.exp > currentTime;
    } catch (error) {
      return false;
    }
  }
  
  private base64UrlEncode(str: string): string {
    return Buffer.from(str)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }
  
  private base64UrlDecode(str: string): string {
    str += '='.repeat((4 - str.length % 4) % 4);
    return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
  }
}

// Export singleton instance
export const rtcTokenService = BytePlusRTCTokenService.getInstance();
```

#### 4. Room Manager Service (backend/services/room-manager.ts)

```typescript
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
    this.supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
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
}

// Export singleton instance
export const roomManager = RoomManager.getInstance();
```

#### 5. Voice API Routes (backend/routes/voice.ts)

```typescript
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
    // TODO: Implement session to room mapping
    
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

export { voice };
```

#### 6. WebSocket Handler (backend/websocket/voice-handler.ts)

```typescript
import { WebSocket, WebSocketServer } from 'ws';
import { roomManager } from '../services/room-manager';

interface VoiceWebSocketMessage {
  type: 'join' | 'leave' | 'mute' | 'unmute' | 'time_sync' | 'participant_update';
  roomId?: string;
  userId?: string;
  userName?: string;
  data?: any;
}

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  roomId?: string;
}

export class VoiceWebSocketHandler {
  private static instance: VoiceWebSocketHandler;
  private wss: WebSocketServer;
  private clients: Map<string, ConnectedClient> = new Map();
  
  private constructor() {
    this.wss = new WebSocketServer({ port: 8080 });
    this.setupWebSocketServer();
  }
  
  public static getInstance(): VoiceWebSocketHandler {
    if (!VoiceWebSocketHandler.instance) {
      VoiceWebSocketHandler.instance = new VoiceWebSocketHandler();
    }
    return VoiceWebSocketHandler.instance;
  }
  
  private setupWebSocketServer(): void {
    this.wss.on('connection', (ws: WebSocket, req) => {
      console.log('New WebSocket connection');
      
      ws.on('message', async (data: Buffer) => {
        try {
          const message: VoiceWebSocketMessage = JSON.parse(data.toString());
          await this.handleMessage(ws, message);
        } catch (error) {
          console.error('Failed to handle WebSocket message:', error);
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Invalid message format'
          }));
        }
      });
      
      ws.on('close', () => {
        this.handleDisconnection(ws);
      });
      
      ws.on('error', (error) => {
        console.error('WebSocket error:', error);
      });
    });
  }
  
  private async handleMessage(ws: WebSocket, message: VoiceWebSocketMessage): Promise<void> {
    const { type, roomId, userId, userName, data } = message;
    
    switch (type) {
      case 'join':
        if (roomId && userId && userName) {
          await this.handleJoin(ws, roomId, userId, userName);
        }
        break;
        
      case 'leave':
        if (roomId && userId) {
          await this.handleLeave(ws, roomId, userId);
        }
        break;
        
      case 'mute':
      case 'unmute':
        if (roomId && userId) {
          await this.handleMuteToggle(roomId, userId, type === 'mute');
        }
        break;
        
      case 'time_sync':
        if (roomId && data) {
          this.broadcastToRoom(roomId, {
            type: 'time_remaining',
            data: { timeRemaining: data.timeRemaining }
          });
        }
        break;
        
      default:
        ws.send(JSON.stringify({
          type: 'error',
          message: 'Unknown message type'
        }));
    }
  }
  
  private async handleJoin(ws: WebSocket, roomId: string, userId: string, userName: string): Promise<void> {
    try {
      const success = await roomManager.addParticipant(roomId, userId, userName);
      
      if (success) {
        // Store client connection
        this.clients.set(userId, { ws, userId, roomId });
        
        // Notify client
        ws.send(JSON.stringify({
          type: 'joined',
          roomId,
          userId
        }));
        
        // Broadcast to other participants
        this.broadcastToRoom(roomId, {
          type: 'participant_joined',
          data: { userId, userName }
        }, userId);
        
        // Send current participants list
        const participants = roomManager.getRoomParticipants(roomId);
        ws.send(JSON.stringify({
          type: 'participants_list',
          data: { participants }
        }));
        
      } else {
        ws.send(JSON.stringify({
          type: 'join_failed',
          message: 'Room is full or inactive'
        }));
      }
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'join_failed',
        message: 'Failed to join room'
      }));
    }
  }
  
  private async handleLeave(ws: WebSocket, roomId: string, userId: string): Promise<void> {
    try {
      await roomManager.removeParticipant(roomId, userId);
      
      // Remove client connection
      this.clients.delete(userId);
      
      // Notify client
      ws.send(JSON.stringify({
        type: 'left',
        roomId,
        userId
      }));
      
      // Broadcast to other participants
      this.broadcastToRoom(roomId, {
        type: 'participant_left',
        data: { userId }
      }, userId);
      
    } catch (error) {
      console.error('Failed to handle leave:', error);
    }
  }
  
  private async handleMuteToggle(roomId: string, userId: string, isMuted: boolean): Promise<void> {
    try {
      await roomManager.updateParticipantMute(roomId, userId, isMuted);
      
      // Broadcast mute status change
      this.broadcastToRoom(roomId, {
        type: 'participant_mute_changed',
        data: { userId, isMuted }
      });
      
    } catch (error) {
      console.error('Failed to handle mute toggle:', error);
    }
  }
  
  private handleDisconnection(ws: WebSocket): void {
    // Find and remove disconnected client
    for (const [userId, client] of this.clients.entries()) {
      if (client.ws === ws) {
        if (client.roomId) {
          this.handleLeave(ws, client.roomId, userId);
        }
        this.clients.delete(userId);
        break;
      }
    }
  }
  
  private broadcastToRoom(roomId: string, message: any, excludeUserId?: string): void {
    for (const [userId, client] of this.clients.entries()) {
      if (client.roomId === roomId && userId !== excludeUserId) {
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.send(JSON.stringify(message));
        }
      }
    }
  }
  
  /**
   * Broadcast time remaining to all participants in room
   */
  public broadcastTimeRemaining(roomId: string, timeRemaining: number): void {
    this.broadcastToRoom(roomId, {
      type: 'time_remaining',
      data: { timeRemaining }
    });
  }
  
  /**
   * Broadcast session ending warning
   */
  public broadcastSessionEnding(roomId: string, secondsRemaining: number): void {
    this.broadcastToRoom(roomId, {
      type: 'session_ending',
      data: { secondsRemaining }
    });
  }
}

// Export singleton instance
export const voiceWebSocketHandler = VoiceWebSocketHandler.getInstance();
```

#### 7. Updated Hono Server (backend/hono.ts)

```typescript
import { Hono } from "hono";
import { trpcServer } from "@hono/trpc-server";
import { cors } from "hono/cors";
import { appRouter } from "./trpc/app-router";
import { createContext } from "./trpc/create-context";
import { voice } from "./routes/voice";

const app = new Hono();

app.use("*", cors({
  origin: ["http://localhost:3000", "exp://192.168.1.100:8081"], // Add your Expo dev server
  credentials: true
}));

// Health check
app.get("/", (c) => {
  return c.json({ 
    status: "ok", 
    message: "PomoMate API is running",
    timestamp: new Date().toISOString()
  });
});

// Voice API routes
app.route("/api/voice", voice);

// tRPC routes
app.use(
  "/trpc/*",
  trpcServer({
    endpoint: "/api/trpc",
    router: appRouter,
    createContext,
  })
);

// Error handling
app.onError((err, c) => {
  console.error('Server error:', err);
  return c.json({
    success: false,
    error: 'Internal server error'
  }, 500);
});

export default app;
```

### クライアント実装（React Native/Expo）

#### 8. Voice Room Hook (hooks/useVoiceRoom.ts)

```typescript
import { useState, useEffect, useCallback, useRef } from 'react';
import { Platform } from 'react-native';

// TODO: Install BytePlus RTC React Native SDK
// import { RTCEngine, RTCEngineConfig } from '@byteplus/rtc-react-native';

interface VoiceRoomConfig {
  roomId: string;
  userId: string;
  userName: string;
  token: string;
  serverUrl: string;
}

interface Participant {
  userId: string;
  userName: string;
  isMuted: boolean;
  isHost: boolean;
  isSpeaking: boolean;
}

interface UseVoiceRoomReturn {
  isConnected: boolean;
  isJoining: boolean;
  isMuted: boolean;
  participants: Participant[];
  currentSpeaker: string | null;
  error: string | null;
  
  // Actions
  joinRoom: (config: VoiceRoomConfig) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  toggleMute: () => Promise<void>;
  switchAudioDevice: (device: 'speaker' | 'earpiece' | 'bluetooth') => Promise<void>;
}

export const useVoiceRoom = (): UseVoiceRoomReturn => {
  const [isConnected, setIsConnected] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [currentSpeaker, setCurrentSpeaker] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // TODO: Initialize BytePlus RTC Engine
  const rtcEngine = useRef<any>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const currentRoomId = useRef<string | null>(null);
  const currentUserId = useRef<string | null>(null);
  
  /**
   * Initialize RTC Engine
   */
  const initializeRTCEngine = useCallback(async () => {
    try {
      // TODO: Implement BytePlus RTC initialization
      /*
      const config: RTCEngineConfig = {
        appId: 'your_app_id',
        logLevel: 'info',
        audioScenario: 'communication',
        audioProfile: 'standard'
      };
      
      rtcEngine.current = await RTCEngine.create(config);
      
      // Set up event listeners
      rtcEngine.current.on('userJoined', (userId: string) => {
        console.log('User joined:', userId);
        // Update participants list
      });
      
      rtcEngine.current.on('userLeft', (userId: string) => {
        console.log('User left:', userId);
        // Update participants list
      });
      
      rtcEngine.current.on('audioVolumeIndication', (speakers: any[]) => {
        // Update speaking status
        const activeSpeaker = speakers.find(s => s.volume > 30);
        setCurrentSpeaker(activeSpeaker?.userId || null);
      });
      
      rtcEngine.current.on('error', (error: any) => {
        console.error('RTC Engine error:', error);
        setError(error.message);
      });
      */
      
      console.log('RTC Engine initialized (mock)');
    } catch (err) {
      console.error('Failed to initialize RTC Engine:', err);
      setError('Failed to initialize voice engine');
    }
  }, []);
  
  /**
   * Connect to WebSocket for real-time updates
   */
  const connectWebSocket = useCallback((roomId: string, userId: string, userName: string) => {
    try {
      const wsUrl = `ws://localhost:8080`; // TODO: Use environment variable
      wsRef.current = new WebSocket(wsUrl);
      
      wsRef.current.onopen = () => {
        console.log('WebSocket connected');
        // Join room
        wsRef.current?.send(JSON.stringify({
          type: 'join',
          roomId,
          userId,
          userName
        }));
      };
      
      wsRef.current.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          handleWebSocketMessage(message);
        } catch (err) {
          console.error('Failed to parse WebSocket message:', err);
        }
      };
      
      wsRef.current.onerror = (error) => {
        console.error('WebSocket error:', error);
        setError('Connection error');
      };
      
      wsRef.current.onclose = () => {
        console.log('WebSocket disconnected');
        setIsConnected(false);
      };
      
    } catch (err) {
      console.error('Failed to connect WebSocket:', err);
      setError('Failed to connect to voice server');
    }
  }, []);
  
  /**
   * Handle WebSocket messages
   */
  const handleWebSocketMessage = useCallback((message: any) => {
    switch (message.type) {
      case 'joined':
        setIsConnected(true);
        setIsJoining(false);
        setError(null);
        break;
        
      case 'join_failed':
        setIsJoining(false);
        setError(message.message);
        break;
        
      case 'participants_list':
        setParticipants(message.data.participants);
        break;
        
      case 'participant_joined':
        setParticipants(prev => [...prev, {
          userId: message.data.userId,
          userName: message.data.userName,
          isMuted: false,
          isHost: false,
          isSpeaking: false
        }]);
        break;
        
      case 'participant_left':
        setParticipants(prev => prev.filter(p => p.userId !== message.data.userId));
        break;
        
      case 'participant_mute_changed':
        setParticipants(prev => prev.map(p => 
          p.userId === message.data.userId 
            ? { ...p, isMuted: message.data.isMuted }
            : p
        ));
        break;
        
      case 'time_remaining':
        // Handle time sync if needed
        break;
        
      case 'session_ending':
        // Show warning UI
        console.log(`Session ending in ${message.data.secondsRemaining} seconds`);
        break;
        
      case 'error':
        setError(message.message);
        break;
        
      default:
        console.log('Unknown WebSocket message:', message);
    }
  }, []);
  
  /**
   * Join voice room
   */
  const joinRoom = useCallback(async (config: VoiceRoomConfig): Promise<boolean> => {
    try {
      setIsJoining(true);
      setError(null);
      
      // Initialize RTC Engine if not already done
      if (!rtcEngine.current) {
        await initializeRTCEngine();
      }
      
      // TODO: Join BytePlus RTC room
      /*
      await rtcEngine.current.joinRoom({
        roomId: config.roomId,
        userId: config.userId,
        token: config.token,
        serverUrl: config.serverUrl
      });
      */
      
      // Connect WebSocket
      connectWebSocket(config.roomId, config.userId, config.userName);
      
      currentRoomId.current = config.roomId;
      currentUserId.current = config.userId;
      
      console.log('Joining room (mock):', config.roomId);
      
      // Mock successful join after delay
      setTimeout(() => {
        setIsConnected(true);
        setIsJoining(false);
      }, 2000);
      
      return true;
    } catch (err) {
      console.error('Failed to join room:', err);
      setError('Failed to join voice room');
      setIsJoining(false);
      return false;
    }
  }, [initializeRTCEngine, connectWebSocket]);
  
  /**
   * Leave voice room
   */
  const leaveRoom = useCallback(async (): Promise<void> => {
    try {
      // Leave RTC room
      if (rtcEngine.current && currentRoomId.current) {
        // TODO: Implement BytePlus RTC leave
        // await rtcEngine.current.leaveRoom();
        console.log('Left RTC room (mock)');
      }
      
      // Send leave message via WebSocket
      if (wsRef.current && currentRoomId.current && currentUserId.current) {
        wsRef.current.send(JSON.stringify({
          type: 'leave',
          roomId: currentRoomId.current,
          userId: currentUserId.current
        }));
      }
      
      // Close WebSocket
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      
      // Reset state
      setIsConnected(false);
      setParticipants([]);
      setCurrentSpeaker(null);
      setError(null);
      currentRoomId.current = null;
      currentUserId.current = null;
      
    } catch (err) {
      console.error('Failed to leave room:', err);
      setError('Failed to leave voice room');
    }
  }, []);
  
  /**
   * Toggle mute status
   */
  const toggleMute = useCallback(async (): Promise<void> => {
    try {
      const newMutedState = !isMuted;
      
      // TODO: Implement BytePlus RTC mute
      /*
      if (rtcEngine.current) {
        await rtcEngine.current.muteLocalAudio(newMutedState);
      }
      */
      
      // Send mute status via WebSocket
      if (wsRef.current && currentRoomId.current && currentUserId.current) {
        wsRef.current.send(JSON.stringify({
          type: newMutedState ? 'mute' : 'unmute',
          roomId: currentRoomId.current,
          userId: currentUserId.current
        }));
      }
      
      setIsMuted(newMutedState);
      console.log('Toggled mute (mock):', newMutedState);
      
    } catch (err) {
      console.error('Failed to toggle mute:', err);
      setError('Failed to toggle mute');
    }
  }, [isMuted]);
  
  /**
   * Switch audio device
   */
  const switchAudioDevice = useCallback(async (device: 'speaker' | 'earpiece' | 'bluetooth'): Promise<void> => {
    try {
      // TODO: Implement BytePlus RTC audio device switching
      /*
      if (rtcEngine.current) {
        await rtcEngine.current.setAudioRoute(device);
      }
      */
      
      console.log('Switched audio device (mock):', device);
      
    } catch (err) {
      console.error('Failed to switch audio device:', err);
      setError('Failed to switch audio device');
    }
  }, []);
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      leaveRoom();
    };
  }, [leaveRoom]);
  
  return {
    isConnected,
    isJoining,
    isMuted,
    participants,
    currentSpeaker,
    error,
    joinRoom,
    leaveRoom,
    toggleMute,
    switchAudioDevice
  };
};
```

#### 9. Voice Room Component (components/VoiceRoom.tsx)

```typescript
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useVoiceRoom } from '../hooks/useVoiceRoom';

interface VoiceRoomProps {
  roomId?: string;
  userId: string;
  userName: string;
  isBreakActive: boolean;
  timeRemaining: number;
  onError?: (error: string) => void;
}

export const VoiceRoom: React.FC<VoiceRoomProps> = ({
  roomId,
  userId,
  userName,
  isBreakActive,
  timeRemaining,
  onError
}) => {
  const {
    isConnected,
    isJoining,
    isMuted,
    participants,
    currentSpeaker,
    error,
    joinRoom,
    leaveRoom,
    toggleMute,
    switchAudioDevice
  } = useVoiceRoom();
  
  const [audioDevice, setAudioDevice] = useState<'speaker' | 'earpiece' | 'bluetooth'>('speaker');
  const [showParticipants, setShowParticipants] = useState(false);
  
  // Auto join/leave based on break status
  useEffect(() => {
    if (isBreakActive && roomId && !isConnected && !isJoining) {
      handleAutoJoin();
    } else if (!isBreakActive && isConnected) {
      handleAutoLeave();
    }
  }, [isBreakActive, roomId, isConnected, isJoining]);
  
  // Handle errors
  useEffect(() => {
    if (error) {
      onError?.(error);
    }
  }, [error, onError]);
  
  const handleAutoJoin = async () => {
    if (!roomId) return;
    
    try {
      // Get RTC token from server
      const response = await fetch('/api/voice/rtc/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId,
          userId,
          role: 'guest'
        })
      });
      
      const result = await response.json();
      
      if (result.success) {
        await joinRoom({
          roomId: result.data.roomId,
          userId,
          userName,
          token: result.data.token,
          serverUrl: result.data.serverUrl
        });
      } else {
        onError?.(result.error || 'Failed to get room token');
      }
    } catch (err) {
      onError?.('Failed to join voice room');
    }
  };
  
  const handleAutoLeave = async () => {
    await leaveRoom();
  };
  
  const handleMuteToggle = async () => {
    await toggleMute();
  };
  
  const handleAudioDeviceSwitch = async () => {
    const devices: Array<'speaker' | 'earpiece' | 'bluetooth'> = ['speaker', 'earpiece', 'bluetooth'];
    const currentIndex = devices.indexOf(audioDevice);
    const nextDevice = devices[(currentIndex + 1) % devices.length];
    
    await switchAudioDevice(nextDevice);
    setAudioDevice(nextDevice);
  };
  
  const handleEmergencyLeave = () => {
    Alert.alert(
      'Leave Voice Room',
      'Are you sure you want to leave the voice room?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: handleAutoLeave }
      ]
    );
  };
  
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };
  
  const getAudioDeviceIcon = () => {
    switch (audioDevice) {
      case 'speaker': return 'volume-high';
      case 'earpiece': return 'phone-portrait';
      case 'bluetooth': return 'bluetooth';
      default: return 'volume-high';
    }
  };
  
  if (!isBreakActive) {
    return null; // Don't show during focus time
  }
  
  return (
    <View style={styles.container}>
      {/* Time Remaining Badge */}
      <View style={styles.timeBadge}>
        <Text style={styles.timeText}>{formatTime(timeRemaining)}</Text>
      </View>
      
      {/* Connection Status */}
      <View style={styles.statusContainer}>
        {isJoining && (
          <View style={styles.joiningContainer}>
            <ActivityIndicator size="small" color="#6366F1" />
            <Text style={styles.statusText}>Joining voice room...</Text>
          </View>
        )}
        
        {isConnected && (
          <View style={styles.connectedContainer}>
            <View style={styles.connectedIndicator} />
            <Text style={styles.statusText}>Voice room active</Text>
          </View>
        )}
        
        {error && (
          <View style={styles.errorContainer}>
            <Ionicons name="warning" size={16} color="#EF4444" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}
      </View>
      
      {/* Participants */}
      {isConnected && (
        <View style={styles.participantsContainer}>
          <TouchableOpacity 
            style={styles.participantsToggle}
            onPress={() => setShowParticipants(!showParticipants)}
          >
            <Text style={styles.participantsCount}>
              {participants.length} participant{participants.length !== 1 ? 's' : ''}
            </Text>
            <Ionicons 
              name={showParticipants ? 'chevron-up' : 'chevron-down'} 
              size={16} 
              color="#6B7280" 
            />
          </TouchableOpacity>
          
          {showParticipants && (
            <View style={styles.participantsList}>
              {participants.map((participant) => (
                <View key={participant.userId} style={styles.participantItem}>
                  <View style={[
                    styles.participantAvatar,
                    participant.isSpeaking && styles.speakingAvatar
                  ]}>
                    <Text style={styles.participantInitial}>
                      {participant.userName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.participantName}>{participant.userName}</Text>
                  {participant.isMuted && (
                    <Ionicons name="mic-off" size={14} color="#EF4444" />
                  )}
                  {participant.isHost && (
                    <View style={styles.hostBadge}>
                      <Text style={styles.hostText}>HOST</Text>
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      )}
      
      {/* Controls */}
      {isConnected && (
        <View style={styles.controlsContainer}>
          {/* Mute Button */}
          <TouchableOpacity 
            style={[styles.controlButton, isMuted && styles.mutedButton]}
            onPress={handleMuteToggle}
          >
            <Ionicons 
              name={isMuted ? 'mic-off' : 'mic'} 
              size={20} 
              color={isMuted ? '#EF4444' : '#FFFFFF'} 
            />
          </TouchableOpacity>
          
          {/* Audio Device Button */}
          <TouchableOpacity 
            style={styles.controlButton}
            onPress={handleAudioDeviceSwitch}
          >
            <Ionicons 
              name={getAudioDeviceIcon()} 
              size={20} 
              color="#FFFFFF" 
            />
          </TouchableOpacity>
          
          {/* Emergency Leave Button */}
          <TouchableOpacity 
            style={styles.leaveButton}
            onPress={handleEmergencyLeave}
          >
            <Ionicons name="call" size={16} color="#EF4444" />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 100,
    left: 16,
    right: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  timeBadge: {
    position: 'absolute',
    top: -8,
    right: 16,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  timeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  statusContainer: {
    marginBottom: 12,
  },
  joiningContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  connectedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  connectedIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  statusText: {
    fontSize: 14,
    color: '#6B7280',
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontSize: 14,
    color: '#EF4444',
  },
  participantsContainer: {
    marginBottom: 12,
  },
  participantsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  participantsCount: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '500',
  },
  participantsList: {
    marginTop: 8,
    gap: 8,
  },
  participantItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  participantAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakingAvatar: {
    backgroundColor: '#10B981',
  },
  participantInitial: {
    fontSize: 10,
    fontWeight: '600',
    color: '#374151',
  },
  participantName: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
  },
  hostBadge: {
    backgroundColor: '#6366F1',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  hostText: {
    fontSize: 10,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  controlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  controlButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#6366F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutedButton: {
    backgroundColor: '#FEE2E2',
  },
  leaveButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
  },
});
```

#### 10. Timer Store Integration (store/timerStore.ts - 追加部分)

```typescript
// 既存のtimerStore.tsに以下を追加

interface VoiceRoomState {
  currentRoomId: string | null;
  isVoiceEnabled: boolean;
  autoJoinVoice: boolean;
}

// TimerStateインターフェースに追加
interface TimerState {
  // ... 既存のプロパティ
  
  // Voice room properties
  voiceRoom: VoiceRoomState;
  
  // Voice room actions
  setVoiceRoomId: (roomId: string | null) => void;
  toggleVoiceEnabled: () => void;
  setAutoJoinVoice: (enabled: boolean) => void;
  startBreakWithVoice: (teamId: string, userId: string) => Promise<void>;
}

// useTimerStoreの実装に追加
export const useTimerStore = create<TimerState>()(
  persist(
    (set, get) => ({
      // ... 既存のプロパティ
      
      // Voice room properties
      voiceRoom: {
        currentRoomId: null,
        isVoiceEnabled: true,
        autoJoinVoice: true,
      },
      
      // ... 既存のアクション
      
      // Voice room actions
      setVoiceRoomId: (roomId: string | null) => {
        set(state => ({
          voiceRoom: { ...state.voiceRoom, currentRoomId: roomId }
        }));
      },
      
      toggleVoiceEnabled: () => {
        set(state => ({
          voiceRoom: { ...state.voiceRoom, isVoiceEnabled: !state.voiceRoom.isVoiceEnabled }
        }));
      },
      
      setAutoJoinVoice: (enabled: boolean) => {
        set(state => ({
          voiceRoom: { ...state.voiceRoom, autoJoinVoice: enabled }
        }));
      },
      
      startBreakWithVoice: async (teamId: string, userId: string) => {
        const { voiceRoom } = get();
        
        if (!voiceRoom.isVoiceEnabled || !voiceRoom.autoJoinVoice) {
          return;
        }
        
        try {
          // Start break session and create voice room
          const response = await fetch('/api/voice/session/start', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              teamId,
              userId,
              breakDuration: get().shortBreakDuration * 60
            })
          });
          
          const result = await response.json();
          
          if (result.success) {
            get().setVoiceRoomId(result.data.roomId);
          } else {
            console.error('Failed to start voice session:', result.error);
          }
        } catch (error) {
          console.error('Failed to start voice session:', error);
        }
      },
      
      // 既存のcompleteSessionを更新
      completeSession: () => {
        const { 
          currentMode, 
          completedSessions, 
          consecutiveSessionsCount, 
          sessionsUntilLongBreak,
          autoStartBreaks,
          voiceRoom
        } = get();
        
        if (currentMode === 'focus') {
          const newCompletedSessions = completedSessions + 1;
          const newConsecutiveCount = consecutiveSessionsCount + 1;
          
          // Determine next mode
          const shouldTakeLongBreak = newConsecutiveCount >= sessionsUntilLongBreak;
          const nextMode: TimerMode = shouldTakeLongBreak ? 'longBreak' : 'shortBreak';
          
          // Start voice session for break if enabled
          if (voiceRoom.isVoiceEnabled && voiceRoom.autoJoinVoice) {
            // TODO: Get current team and user info
            // get().startBreakWithVoice(teamId, userId);
          }
          
          set({
            currentMode: nextMode,
            timeRemaining: nextMode === 'longBreak' 
              ? get().longBreakDuration * 60 
              : get().shortBreakDuration * 60,
            completedSessions: newCompletedSessions,
            consecutiveSessionsCount: shouldTakeLongBreak ? 0 : newConsecutiveCount,
            isRunning: autoStartBreaks,
          });
        } else {
          // Break completed, return to focus
          set({
            currentMode: 'focus',
            timeRemaining: get().focusDuration * 60,
            isRunning: get().autoStartFocus,
          });
          
          // Clear voice room
          get().setVoiceRoomId(null);
        }
      },
      
      // ... 既存のアクション
    }),
    {
      name: 'timer-storage',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
```

### テスト指示

#### 11. E2Eテストシナリオ

```typescript
// __tests__/voice-integration.test.ts

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';

describe('Voice Integration E2E Tests', () => {
  let testUsers: Array<{ id: string; name: string }>;
  let testTeamId: string;
  
  beforeEach(async () => {
    // Setup test users and team
    testUsers = [
      { id: 'user1', name: 'Alice' },
      { id: 'user2', name: 'Bob' },
      { id: 'user3', name: 'Charlie' }
    ];
    testTeamId = 'test-team-123';
  });
  
  afterEach(async () => {
    // Cleanup test data
  });
  
  it('should create voice room when break starts', async () => {
    // Test: Start break session
    const response = await fetch('/api/voice/session/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamId: testTeamId,
        userId: testUsers[0].id,
        breakDuration: 300
      })
    });
    
    const result = await response.json();
    expect(result.success).toBe(true);
    expect(result.data.roomId).toBeDefined();
    expect(result.data.byteplusRoomId).toBeDefined();
  });
  
  it('should allow multiple users to join voice room', async () => {
    // Create room
    const createResponse = await fetch('/api/voice/session/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamId: testTeamId,
        userId: testUsers[0].id,
        breakDuration: 300
      })
    });
    
    const createResult = await createResponse.json();
    const roomId = createResult.data.roomId;
    
    // Test multiple users getting tokens
    for (const user of testUsers) {
      const tokenResponse = await fetch('/api/voice/rtc/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId,
          userId: user.id,
          role: 'guest'
        })
      });
      
      const tokenResult = await tokenResponse.json();
      expect(tokenResult.success).toBe(true);
      expect(tokenResult.data.token).toBeDefined();
    }
  });
  
  it('should handle network disconnection and reconnection', async () => {
    // TODO: Implement network simulation test
    // 1. Join voice room
    // 2. Simulate network disconnection
    // 3. Verify auto-reconnection
    // 4. Verify state synchronization
  });
  
  it('should handle device switching', async () => {
    // TODO: Implement device switching test
    // 1. Join with speaker
    // 2. Switch to earpiece
    // 3. Switch to bluetooth
    // 4. Verify audio continues
  });
  
  it('should enforce room capacity limits', async () => {
    // TODO: Test maximum participants (8 users)
    // 1. Create room
    // 2. Add 8 users
    // 3. Try to add 9th user
    // 4. Verify rejection
  });
  
  it('should sync time remaining across participants', async () => {
    // TODO: Test time synchronization
    // 1. Create room with multiple participants
    // 2. Start timer countdown
    // 3. Verify all participants receive time updates
    // 4. Verify session ending warnings
  });
});
```

### 運用Runbook

#### 12. 監視ダッシュボード設定

```yaml
# monitoring/alerts.yml

voice_room_alerts:
  join_success_rate:
    threshold: 95
    window: 5m
    severity: critical
    description: "Voice room join success rate below 95%"
    
  average_connection_time:
    threshold: 10s
    window: 5m
    severity: warning
    description: "Average connection time exceeding 10 seconds"
    
  api_error_rate:
    threshold: 1
    window: 5m
    severity: critical
    description: "API 5xx error rate above 1%"
    
  concurrent_rooms:
    threshold: 100
    window: 1m
    severity: warning
    description: "High number of concurrent voice rooms"
    
  cost_per_hour:
    threshold: 50
    window: 1h
    severity: warning
    description: "Voice service cost exceeding $50/hour"

metrics_collection:
  - name: byteplus_rtc_cost_usd
    type: gauge
    labels: [region]
```

#### 13. 障害対応手順書 (INCIDENT_RESPONSE.md)

```markdown
# Voice Room 障害対応手順

## 症状別対応フロー

### 1. 音声ルーム参加失敗
**症状**: ユーザーが音声ルームに参加できない
**確認項目**:
- BytePlus RTC トークンの有効性
- ルーム容量制限（8人）
- ネットワーク接続状況
- マイク権限設定

**対応手順**:
1. サーバーログでトークン生成エラーを確認
2. ルーム参加者数を確認
3. 必要に応じてルーム容量を一時的に拡張
4. ユーザーにアプリ再起動を案内

### 2. 音声品質劣化
**症状**: 音声が途切れる、遅延が発生
**確認項目**:
- BytePlus RTC 接続状況
- ネットワーク帯域使用量
- サーバーCPU/メモリ使用率

**対応手順**:
1. BytePlus RTC ダッシュボードで品質メトリクス確認
2. 音声品質設定を一時的に下げる
3. 必要に応じてサーバースケールアップ

### 3. API エラー率上昇
**症状**: 5xx エラーが1%を超える
**確認項目**:
- データベース接続状況
- 外部API（BytePlus）レスポンス時間
- サーバーリソース使用状況

**対応手順**:
1. エラーログの詳細確認
2. データベース接続プール調整
3. 必要に応じてサーバー再起動

## エスカレーション基準

### Level 1 (自動対応)
- 一時的なネットワークエラー
- 個別ユーザーの接続問題

### Level 2 (運用チーム対応)
- 参加成功率 < 90%
- API エラー率 > 0.5%
- 平均接続時間 > 15秒

### Level 3 (開発チーム対応)
- 参加成功率 < 80%
- API エラー率 > 2%
- サービス全体停止

## 復旧手順

### 1. 緊急時サービス停止
```bash
# 音声機能を一時的に無効化
kubectl patch configmap voice-config -p '{"data":{"VOICE_ENABLED":"false"}}'
kubectl rollout restart deployment/pomomate-backend
```

### 2. データベース復旧
```sql
-- 孤立したルームレコードのクリーンアップ
UPDATE voice_rooms SET closed_at = NOW() 
WHERE closed_at IS NULL AND created_at < NOW() - INTERVAL '2 hours';

-- 参加者レコードのクリーンアップ
UPDATE participants SET left_at = NOW() 
WHERE left_at IS NULL AND joined_at < NOW() - INTERVAL '2 hours';
```

### 3. サービス復旧確認
```bash
# ヘルスチェック
curl -f http://localhost:3000/api/voice/health

# 基本機能テスト
npm run test:voice:basic
```
```

#### 14. セットアップガイド (SETUP.md)

```markdown
# PomoMate BytePlus RTC セットアップガイド

## 1. 前提条件

### 必要なアカウント
- BytePlus RTC アカウント
- Firebase プロジェクト
- Supabase プロジェクト
- Expo アカウント（プッシュ通知用）

### 開発環境
- Node.js 22+
- React Native/Expo CLI
- iOS Simulator / Android Emulator

## 2. BytePlus RTC セットアップ

### 2.1 アカウント作成
1. [BytePlus Console](https://console.byteplus.com) でアカウント作成
2. RTC サービスを有効化
3. アプリケーション作成

### 2.2 認証情報取得
```bash
# BytePlus Console から以下を取得
APP_ID=your_app_id
APP_KEY=your_app_key  
SECRET_KEY=your_secret_key
REGION=ap-southeast-1
```

## 3. 環境変数設定

### 3.1 サーバー環境変数 (.env)
```bash
# BytePlus RTC
BYTEPLUS_APP_ID=your_app_id_here
BYTEPLUS_APP_KEY=your_app_key_here
BYTEPLUS_SECRET_KEY=your_secret_key_here
BYTEPLUS_REGION=ap-southeast-1

# Firebase
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_API_KEY=your_api_key

# Supabase
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# Server
PORT=3000
NODE_ENV=development
```

### 3.2 クライアント環境変数 (.env.local)
```bash
EXPO_PUBLIC_API_URL=http://localhost:3000
EXPO_PUBLIC_WS_URL=ws://localhost:8080
```

## 4. 依存関係インストール

### 4.1 サーバー依存関係
```bash
cd backend
npm install @byteplus/rtc-node @supabase/supabase-js firebase-admin ws jsonwebtoken
```

### 4.2 クライアント依存関係
```bash
# TODO: BytePlus RTC React Native SDK リリース後
# npm install @byteplus/rtc-react-native
```

## 5. データベースセットアップ

### 5.1 Supabase テーブル作成
```sql
-- 提供されたDDLスクリプトを実行
-- (Technical Architecture文書参照)
```

## 6. 開発サーバー起動

### 6.1 バックエンド起動
```bash
cd backend
npm run dev
```

### 6.2 フロントエンド起動
```bash
npx expo start --tunnel
```

## 7. 動作確認

### 7.1 基本API テスト
```bash
# ヘルスチェック
curl http://localhost:3000/

# 音声セッション開始テスト
curl -X POST http://localhost:3000/api/voice/session/start \
  -H "Content-Type: application/json" \
  -d '{"teamId":"test","userId":"user1","breakDuration":300}'
```

### 7.2 E2E テスト実行
```bash
npm run test:e2e:voice
```

## 8. 本番デプロイ準備

### 8.1 環境変数設定
- 本番用 BytePlus RTC 認証情報
- 本番用データベース接続情報
- SSL証明書設定

### 8.2 監視設定
- BytePlus RTC ダッシュボード設定
- アラート通知先設定
- ログ収集設定

## 9. トラブルシューティング

### よくある問題
1. **音声ルーム参加失敗**
   - トークン有効期限確認
   - ネットワーク接続確認
   - マイク権限確認

2. **WebSocket接続エラー**
   - ファイアウォール設定確認
   - ポート8080開放確認

3. **音声品質問題**
   - ネットワーク帯域確認
   - デバイス設定確認
```

## 実行コマンド集

### 開発環境
```bash
# 環境セットアップ
cp .env.example .env
# .envファイルを編集

# 依存関係インストール
npm install

# データベースマイグレーション
npm run db:migrate

# 開発サーバー起動
npm run dev:server &
npx expo start --tunnel

# テスト実行
npm run test
npm run test:e2e
```

### 本番デプロイ
```bash
# ビルド
npm run build

# デプロイ
npm run deploy

# モバイルアプリビルド
eas build --platform all
```

## コスト見積もり

### PoC段階（月額）
- BytePlus RTC: 10人 × 5分 × 8回/日 × 22日 × $0.006/分 = 約$53
- Supabase: 無料プラン
- Firebase: 無料プラン
- **合計: 約$53/月**

### 本格運用（100チーム想定）
- BytePlus RTC: 約$530/月
- Supabase Pro: $25/月
- Firebase Blaze: $50/月
- **合計: 約$605/月**

**次: 実装開始 → 段階的機能追加とテスト実行** name: voice_room_joins_total
    type: counter
    labels: [team_id, success]
    
  - name: voice_room_duration_seconds
    type: histogram
    labels: [team_id]
    
  - name: voice_room_participants
    type: gauge
    labels: [room_id]
    
  - name: voice_api_requests_total
    type: counter
    labels: [endpoint, status_code]
    
  -