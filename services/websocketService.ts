import { useVoiceStore } from '../store/voiceStore';

export interface WebSocketMessage {
  type: 'participant_joined' | 'participant_left' | 'participant_updated' | 'room_updated' | 'time_sync' | 'chat_message';
  data: any;
  timestamp: number;
  roomId: string;
  userId?: string;
}

export interface ParticipantUpdateData {
  userId: string;
  updates: {
    isMuted?: boolean;
    isSpeaking?: boolean;
    audioLevel?: number;
    userName?: string;
  };
}

export interface RoomUpdateData {
  timeRemaining?: number;
  isActive?: boolean;
  settings?: any;
}

export interface TimeSyncData {
  serverTime: number;
  timeRemaining: number;
  isRunning: boolean;
  mode: 'focus' | 'shortBreak' | 'longBreak';
}

export interface ChatMessageData {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

class WebSocketService {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private isConnecting = false;
  private currentRoomId: string | null = null;
  private currentUserId: string | null = null;

  constructor() {
    this.setupStoreSubscription();
  }

  private setupStoreSubscription() {
    // Subscribe to voice store changes to handle disconnections
    useVoiceStore.subscribe(
      (state) => state.wsConnection,
      (wsConnection) => {
        if (!wsConnection && this.ws) {
          this.disconnect();
        }
      }
    );
  }

  connect(roomId: string, userId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.isConnecting) {
        reject(new Error('Already connecting'));
        return;
      }

      if (this.ws?.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }

      this.isConnecting = true;
      this.currentRoomId = roomId;
      this.currentUserId = userId;

      const wsUrl = `${process.env.EXPO_PUBLIC_WS_URL || 'ws://localhost:3001'}/voice/${roomId}?userId=${userId}`;
      
      try {
        this.ws = new WebSocket(wsUrl);
        
        this.ws.onopen = () => {
          console.log('WebSocket connected');
          this.isConnecting = false;
          this.reconnectAttempts = 0;
          this.startHeartbeat();
          
          // Update store
          useVoiceStore.getState().connectWebSocket(roomId, userId);
          
          resolve();
        };

        this.ws.onmessage = (event) => {
          this.handleMessage(event);
        };

        this.ws.onclose = (event) => {
          console.log('WebSocket closed:', event.code, event.reason);
          this.isConnecting = false;
          this.stopHeartbeat();
          
          // Update store
          useVoiceStore.getState().disconnectWebSocket();
          
          // Attempt reconnection if not intentional
          if (event.code !== 1000 && this.reconnectAttempts < this.maxReconnectAttempts) {
            this.scheduleReconnect();
          }
        };

        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          this.isConnecting = false;
          reject(error);
        };

        // Timeout for connection
        setTimeout(() => {
          if (this.isConnecting) {
            this.isConnecting = false;
            this.ws?.close();
            reject(new Error('Connection timeout'));
          }
        }, 10000);

      } catch (error) {
        this.isConnecting = false;
        reject(error);
      }
    });
  }

  disconnect() {
    if (this.ws) {
      this.ws.close(1000, 'Intentional disconnect');
      this.ws = null;
    }
    this.stopHeartbeat();
    this.currentRoomId = null;
    this.currentUserId = null;
    this.reconnectAttempts = 0;
  }

  sendMessage(message: Partial<WebSocketMessage>) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn('WebSocket not connected, cannot send message');
      return false;
    }

    const fullMessage: WebSocketMessage = {
      type: message.type!,
      data: message.data,
      timestamp: Date.now(),
      roomId: this.currentRoomId!,
      userId: this.currentUserId!,
      ...message,
    };

    try {
      this.ws.send(JSON.stringify(fullMessage));
      return true;
    } catch (error) {
      console.error('Failed to send WebSocket message:', error);
      return false;
    }
  }

  private handleMessage(event: MessageEvent) {
    try {
      const message: WebSocketMessage = JSON.parse(event.data);
      
      switch (message.type) {
        case 'participant_joined':
          this.handleParticipantJoined(message.data);
          break;
          
        case 'participant_left':
          this.handleParticipantLeft(message.data);
          break;
          
        case 'participant_updated':
          this.handleParticipantUpdated(message.data);
          break;
          
        case 'room_updated':
          this.handleRoomUpdated(message.data);
          break;
          
        case 'time_sync':
          this.handleTimeSync(message.data);
          break;
          
        case 'chat_message':
          this.handleChatMessage(message.data);
          break;
          
        default:
          console.warn('Unknown WebSocket message type:', message.type);
      }
    } catch (error) {
      console.error('Failed to parse WebSocket message:', error);
    }
  }

  private handleParticipantJoined(data: any) {
    const { addParticipant } = useVoiceStore.getState();
    addParticipant({
      id: `${data.userId}-${Date.now()}`,
      userId: data.userId,
      userName: data.userName,
      isHost: data.isHost || false,
      isMuted: data.isMuted || false,
      isSpeaking: false,
      joinedAt: new Date(data.joinedAt),
    });
  }

  private handleParticipantLeft(data: any) {
    const { removeParticipant } = useVoiceStore.getState();
    removeParticipant(data.userId);
  }

  private handleParticipantUpdated(data: ParticipantUpdateData) {
    const { updateParticipant } = useVoiceStore.getState();
    updateParticipant(data.userId, data.updates);
  }

  private handleRoomUpdated(data: RoomUpdateData) {
    const { currentRoom, setCurrentRoom } = useVoiceStore.getState();
    if (currentRoom) {
      setCurrentRoom({
        ...currentRoom,
        ...data,
      });
    }
  }

  private handleTimeSync(data: TimeSyncData) {
    // This would typically sync with timer store
    console.log('Time sync received:', data);
    
    // You can integrate with timer store here
    // const { setMode, setTimeRemaining } = useTimerStore.getState();
    // setMode(data.mode);
    // setTimeRemaining(data.timeRemaining);
  }

  private handleChatMessage(data: ChatMessageData) {
    // This would typically be handled by a chat store or component
    console.log('Chat message received:', data);
  }

  private startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.sendMessage({
          type: 'participant_updated' as any,
          data: { type: 'heartbeat' },
        });
      }
    }, 30000); // Send heartbeat every 30 seconds
  }

  private stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private scheduleReconnect() {
    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
    
    console.log(`Scheduling reconnect attempt ${this.reconnectAttempts} in ${delay}ms`);
    
    setTimeout(() => {
      if (this.currentRoomId && this.currentUserId) {
        this.connect(this.currentRoomId, this.currentUserId).catch(console.error);
      }
    }, delay);
  }

  // Public methods for sending specific message types
  updateParticipant(updates: Partial<{ isMuted: boolean; isSpeaking: boolean; audioLevel: number }>) {
    return this.sendMessage({
      type: 'participant_updated',
      data: { userId: this.currentUserId, updates },
    });
  }

  sendChatMessage(text: string, senderName: string) {
    return this.sendMessage({
      type: 'chat_message',
      data: {
        id: `${Date.now()}-${Math.random()}`,
        senderId: this.currentUserId,
        senderName,
        text,
        timestamp: Date.now(),
      },
    });
  }

  requestTimeSync() {
    return this.sendMessage({
      type: 'time_sync' as any,
      data: { request: true },
    });
  }

  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  get connectionState(): string {
    if (!this.ws) return 'disconnected';
    
    switch (this.ws.readyState) {
      case WebSocket.CONNECTING:
        return 'connecting';
      case WebSocket.OPEN:
        return 'connected';
      case WebSocket.CLOSING:
        return 'closing';
      case WebSocket.CLOSED:
        return 'disconnected';
      default:
        return 'unknown';
    }
  }
}

// Export singleton instance
export const websocketService = new WebSocketService();

// Export hook for React components
export const useWebSocket = () => {
  return {
    connect: websocketService.connect.bind(websocketService),
    disconnect: websocketService.disconnect.bind(websocketService),
    sendMessage: websocketService.sendMessage.bind(websocketService),
    updateParticipant: websocketService.updateParticipant.bind(websocketService),
    sendChatMessage: websocketService.sendChatMessage.bind(websocketService),
    requestTimeSync: websocketService.requestTimeSync.bind(websocketService),
    isConnected: websocketService.isConnected,
    connectionState: websocketService.connectionState,
  };
};