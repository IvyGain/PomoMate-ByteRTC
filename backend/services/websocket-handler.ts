import { WebSocket, WebSocketServer } from 'ws';
import { roomManager } from './room-manager';

interface WebSocketMessage {
  type: 'join_room' | 'leave_room' | 'room_update' | 'participant_update' | 'mute_toggle' | 'ping' | 'pong';
  data?: any;
  roomId?: string;
  userId?: string;
  timestamp?: number;
}

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  roomId?: string;
  lastPing: number;
}

class WebSocketHandler {
  private wss: WebSocketServer | null = null;
  private clients: Map<string, ConnectedClient> = new Map();
  private roomClients: Map<string, Set<string>> = new Map(); // roomId -> Set of clientIds
  private pingInterval: NodeJS.Timeout | null = null;

  /**
   * Initialize WebSocket server
   */
  initialize(server?: any): WebSocketServer {
    const port = parseInt(process.env.WEBSOCKET_PORT || '8081');
    
    this.wss = new WebSocketServer({ 
      port,
      perMessageDeflate: false 
    });

    console.log(`WebSocket server started on port ${port}`);

    this.wss.on('connection', (ws: WebSocket, request) => {
      this.handleConnection(ws, request);
    });

    // Start ping interval to keep connections alive
    this.startPingInterval();

    return this.wss;
  }

  /**
   * Handle new WebSocket connection
   */
  private handleConnection(ws: WebSocket, request: any) {
    const clientId = this.generateClientId();
    const url = new URL(request.url || '', `http://${request.headers.host}`);
    const userId = url.searchParams.get('userId');
    const roomId = url.searchParams.get('roomId');

    if (!userId) {
      ws.close(1008, 'Missing userId parameter');
      return;
    }

    const client: ConnectedClient = {
      ws,
      userId,
      roomId: roomId || undefined,
      lastPing: Date.now()
    };

    this.clients.set(clientId, client);

    // Join room if specified
    if (roomId) {
      this.joinRoom(clientId, roomId);
    }

    console.log(`Client ${clientId} connected (userId: ${userId}, roomId: ${roomId})`);

    // Set up message handler
    ws.on('message', (data: Buffer) => {
      this.handleMessage(clientId, data);
    });

    // Handle disconnection
    ws.on('close', () => {
      this.handleDisconnection(clientId);
    });

    // Handle errors
    ws.on('error', (error) => {
      console.error(`WebSocket error for client ${clientId}:`, error);
      this.handleDisconnection(clientId);
    });

    // Send welcome message
    this.sendToClient(clientId, {
      type: 'room_update',
      data: { status: 'connected', clientId },
      timestamp: Date.now()
    });
  }

  /**
   * Handle incoming WebSocket message
   */
  private handleMessage(clientId: string, data: Buffer) {
    try {
      const message: WebSocketMessage = JSON.parse(data.toString());
      const client = this.clients.get(clientId);

      if (!client) {
        return;
      }

      switch (message.type) {
        case 'join_room':
          if (message.roomId) {
            this.joinRoom(clientId, message.roomId);
          }
          break;

        case 'leave_room':
          if (client.roomId) {
            this.leaveRoom(clientId);
          }
          break;

        case 'mute_toggle':
          if (client.roomId && message.data) {
            this.handleMuteToggle(client.roomId, client.userId, message.data.isMuted);
          }
          break;

        case 'ping':
          client.lastPing = Date.now();
          this.sendToClient(clientId, {
            type: 'pong',
            timestamp: Date.now()
          });
          break;

        default:
          console.warn(`Unknown message type: ${message.type}`);
      }
    } catch (error) {
      console.error(`Error parsing message from client ${clientId}:`, error);
    }
  }

  /**
   * Handle client disconnection
   */
  private handleDisconnection(clientId: string) {
    const client = this.clients.get(clientId);
    
    if (client) {
      if (client.roomId) {
        this.leaveRoom(clientId);
      }
      
      this.clients.delete(clientId);
      console.log(`Client ${clientId} disconnected`);
    }
  }

  /**
   * Join a room
   */
  private joinRoom(clientId: string, roomId: string) {
    const client = this.clients.get(clientId);
    if (!client) return;

    // Leave current room if any
    if (client.roomId) {
      this.leaveRoom(clientId);
    }

    // Join new room
    client.roomId = roomId;
    
    if (!this.roomClients.has(roomId)) {
      this.roomClients.set(roomId, new Set());
    }
    
    this.roomClients.get(roomId)!.add(clientId);

    // Notify room about new participant
    this.broadcastToRoom(roomId, {
      type: 'participant_update',
      data: {
        action: 'joined',
        userId: client.userId,
        participantCount: this.roomClients.get(roomId)!.size
      },
      roomId,
      timestamp: Date.now()
    }, clientId);

    // Send current room status to the new participant
    const room = roomManager.getRoom(roomId);
    if (room) {
      const participants = roomManager.getRoomParticipants(roomId);
      this.sendToClient(clientId, {
        type: 'room_update',
        data: {
          room: {
            id: room.id,
            isActive: room.isActive,
            participantCount: room.participants.length,
            maxParticipants: room.maxParticipants
          },
          participants: participants.map(p => ({
            userId: p.userId,
            userName: p.userName,
            isMuted: p.isMuted,
            isHost: p.isHost
          }))
        },
        roomId,
        timestamp: Date.now()
      });
    }

    console.log(`Client ${clientId} joined room ${roomId}`);
  }

  /**
   * Leave current room
   */
  private leaveRoom(clientId: string) {
    const client = this.clients.get(clientId);
    if (!client || !client.roomId) return;

    const roomId = client.roomId;
    const roomClients = this.roomClients.get(roomId);
    
    if (roomClients) {
      roomClients.delete(clientId);
      
      // Notify room about participant leaving
      this.broadcastToRoom(roomId, {
        type: 'participant_update',
        data: {
          action: 'left',
          userId: client.userId,
          participantCount: roomClients.size
        },
        roomId,
        timestamp: Date.now()
      });

      // Clean up empty room
      if (roomClients.size === 0) {
        this.roomClients.delete(roomId);
      }
    }

    client.roomId = undefined;
    console.log(`Client ${clientId} left room ${roomId}`);
  }

  /**
   * Handle mute toggle
   */
  private handleMuteToggle(roomId: string, userId: string, isMuted: boolean) {
    // Update in room manager
    roomManager.updateParticipantMute(roomId, userId, isMuted);

    // Broadcast to room
    this.broadcastToRoom(roomId, {
      type: 'participant_update',
      data: {
        action: 'mute_changed',
        userId,
        isMuted
      },
      roomId,
      timestamp: Date.now()
    });
  }

  /**
   * Broadcast message to all clients in a room
   */
  public broadcastToRoom(roomId: string, message: WebSocketMessage, excludeClientId?: string) {
    const roomClients = this.roomClients.get(roomId);
    if (!roomClients) return;

    const messageStr = JSON.stringify(message);

    roomClients.forEach(clientId => {
      if (clientId !== excludeClientId) {
        const client = this.clients.get(clientId);
        if (client && client.ws.readyState === WebSocket.OPEN) {
          client.ws.send(messageStr);
        }
      }
    });
  }

  /**
   * Send message to specific client
   */
  public sendToClient(clientId: string, message: WebSocketMessage) {
    const client = this.clients.get(clientId);
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(message));
    }
  }

  /**
   * Broadcast to all clients of a specific user
   */
  public broadcastToUser(userId: string, message: WebSocketMessage) {
    this.clients.forEach((client, clientId) => {
      if (client.userId === userId && client.ws.readyState === WebSocket.OPEN) {
        this.sendToClient(clientId, message);
      }
    });
  }

  /**
   * Start ping interval to keep connections alive
   */
  private startPingInterval() {
    this.pingInterval = setInterval(() => {
      const now = Date.now();
      const timeout = 30000; // 30 seconds

      this.clients.forEach((client, clientId) => {
        if (now - client.lastPing > timeout) {
          console.log(`Client ${clientId} timed out, closing connection`);
          client.ws.close();
          this.handleDisconnection(clientId);
        } else if (client.ws.readyState === WebSocket.OPEN) {
          // Send ping
          this.sendToClient(clientId, {
            type: 'ping',
            timestamp: now
          });
        }
      });
    }, 15000); // Check every 15 seconds
  }

  /**
   * Generate unique client ID
   */
  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Get connected clients count
   */
  public getConnectedClientsCount(): number {
    return this.clients.size;
  }

  /**
   * Get room clients count
   */
  public getRoomClientsCount(roomId: string): number {
    return this.roomClients.get(roomId)?.size || 0;
  }

  /**
   * Close WebSocket server
   */
  public close() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }

    this.clients.forEach((client) => {
      client.ws.close();
    });

    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }

    this.clients.clear();
    this.roomClients.clear();
  }
}

// Export singleton instance
export const webSocketHandler = new WebSocketHandler();