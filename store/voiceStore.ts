import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

// Types
export interface VoiceParticipant {
  id: string;
  userId: string;
  userName: string;
  isHost: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  joinedAt: Date;
  audioLevel?: number;
}

export interface VoiceRoom {
  id: string;
  sessionId: string;
  byteplusRoomId: string;
  isActive: boolean;
  participants: VoiceParticipant[];
  maxParticipants: number;
  createdAt: Date;
  settings: {
    audioOnly: boolean;
    noiseSuppress: boolean;
    autoJoin: boolean;
  };
}

export interface VoiceConnection {
  status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'failed';
  quality: 'excellent' | 'good' | 'poor' | 'bad' | 'very_bad' | 'down';
  latency?: number;
  lastError?: string;
}

export interface VoiceSettings {
  autoJoin: boolean;
  defaultMuted: boolean;
  noiseSuppress: boolean;
  audioQuality: 'low' | 'medium' | 'high';
  microphoneDeviceId?: string;
  speakerDeviceId?: string;
}

interface VoiceState {
  // Current room state
  currentRoom: VoiceRoom | null;
  currentUserId: string | null;
  
  // Connection state
  connection: VoiceConnection;
  
  // User settings
  settings: VoiceSettings;
  
  // Local audio state
  isLocalMuted: boolean;
  isLocalSpeaking: boolean;
  localAudioLevel: number;
  
  // WebSocket connection
  wsConnection: WebSocket | null;
  
  // Actions
  setCurrentRoom: (room: VoiceRoom | null) => void;
  setCurrentUserId: (userId: string | null) => void;
  updateConnection: (connection: Partial<VoiceConnection>) => void;
  updateSettings: (settings: Partial<VoiceSettings>) => void;
  
  // Room actions
  joinRoom: (roomId: string, userId: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  toggleMute: () => Promise<void>;
  
  // Participant actions
  addParticipant: (participant: VoiceParticipant) => void;
  removeParticipant: (userId: string) => void;
  updateParticipant: (userId: string, updates: Partial<VoiceParticipant>) => void;
  
  // WebSocket actions
  connectWebSocket: (roomId: string, userId: string) => void;
  disconnectWebSocket: () => void;
  sendWebSocketMessage: (message: any) => void;
  handleWebSocketMessage: (message: any) => void;
  
  // Audio actions
  setLocalMuted: (muted: boolean) => void;
  setLocalSpeaking: (speaking: boolean) => void;
  setLocalAudioLevel: (level: number) => void;
  
  // Utility actions
  reset: () => void;
}

const initialSettings: VoiceSettings = {
  autoJoin: true,
  defaultMuted: false,
  noiseSuppress: true,
  audioQuality: 'medium',
};

const initialConnection: VoiceConnection = {
  status: 'disconnected',
  quality: 'good',
};

export const useVoiceStore = create<VoiceState>()(
  subscribeWithSelector((set, get) => ({
    // Initial state
    currentRoom: null,
    currentUserId: null,
    connection: initialConnection,
    settings: initialSettings,
    isLocalMuted: false,
    isLocalSpeaking: false,
    localAudioLevel: 0,
    wsConnection: null,

    // Basic setters
    setCurrentRoom: (room) => set({ currentRoom: room }),
    setCurrentUserId: (userId) => set({ currentUserId: userId }),
    updateConnection: (connection) => 
      set((state) => ({ 
        connection: { ...state.connection, ...connection } 
      })),
    updateSettings: (settings) => 
      set((state) => ({ 
        settings: { ...state.settings, ...settings } 
      })),

    // Room actions
    joinRoom: async (roomId: string, userId: string) => {
      try {
        set({ connection: { ...get().connection, status: 'connecting' } });
        
        // Connect WebSocket first
        get().connectWebSocket(roomId, userId);
        
        // Call API to join room
        const response = await fetch(`/api/voice/room/${roomId}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, userName: 'User' }) // TODO: Get real user name
        });
        
        if (!response.ok) {
          throw new Error('Failed to join room');
        }
        
        const data = await response.json();
        
        if (data.success) {
          set({ 
            connection: { ...get().connection, status: 'connected' },
            currentUserId: userId 
          });
          return true;
        } else {
          throw new Error(data.error || 'Failed to join room');
        }
      } catch (error) {
        console.error('Failed to join room:', error);
        set({ 
          connection: { 
            ...get().connection, 
            status: 'failed',
            lastError: error instanceof Error ? error.message : 'Unknown error'
          } 
        });
        return false;
      }
    },

    leaveRoom: async () => {
      const { currentRoom, currentUserId } = get();
      if (!currentRoom || !currentUserId) return;
      
      try {
        // Call API to leave room
        await fetch(`/api/voice/room/${currentRoom.id}/leave`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: currentUserId })
        });
        
        // Disconnect WebSocket
        get().disconnectWebSocket();
        
        // Reset state
        set({
          currentRoom: null,
          connection: initialConnection,
          isLocalMuted: false,
          isLocalSpeaking: false,
          localAudioLevel: 0
        });
      } catch (error) {
        console.error('Failed to leave room:', error);
      }
    },

    toggleMute: async () => {
      const { currentRoom, currentUserId, isLocalMuted } = get();
      if (!currentRoom || !currentUserId) return;
      
      const newMutedState = !isLocalMuted;
      
      try {
        // Update local state immediately for responsiveness
        set({ isLocalMuted: newMutedState });
        
        // Call API to update mute state
        await fetch(`/api/voice/room/${currentRoom.id}/mute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: currentUserId, isMuted: newMutedState })
        });
        
        // Send WebSocket message
        get().sendWebSocketMessage({
          type: 'mute_toggle',
          roomId: currentRoom.id,
          userId: currentUserId,
          data: { isMuted: newMutedState }
        });
      } catch (error) {
        console.error('Failed to toggle mute:', error);
        // Revert local state on error
        set({ isLocalMuted: !newMutedState });
      }
    },

    // Participant actions
    addParticipant: (participant) => 
      set((state) => ({
        currentRoom: state.currentRoom ? {
          ...state.currentRoom,
          participants: [...state.currentRoom.participants, participant]
        } : null
      })),

    removeParticipant: (userId) => 
      set((state) => ({
        currentRoom: state.currentRoom ? {
          ...state.currentRoom,
          participants: state.currentRoom.participants.filter(p => p.userId !== userId)
        } : null
      })),

    updateParticipant: (userId, updates) => 
      set((state) => ({
        currentRoom: state.currentRoom ? {
          ...state.currentRoom,
          participants: state.currentRoom.participants.map(p => 
            p.userId === userId ? { ...p, ...updates } : p
          )
        } : null
      })),

    // WebSocket actions
    connectWebSocket: (roomId: string, userId: string) => {
      const { wsConnection } = get();
      
      // Close existing connection
      if (wsConnection) {
        wsConnection.close();
      }
      
      const wsUrl = `ws://localhost:8081?roomId=${roomId}&userId=${userId}`;
      const ws = new WebSocket(wsUrl);
      
      ws.onopen = () => {
        console.log('WebSocket connected');
        set({ wsConnection: ws });
      };
      
      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          get().handleWebSocketMessage(message);
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error);
        }
      };
      
      ws.onclose = () => {
        console.log('WebSocket disconnected');
        set({ wsConnection: null });
      };
      
      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        set({ 
          connection: { 
            ...get().connection, 
            status: 'failed',
            lastError: 'WebSocket connection failed'
          } 
        });
      };
    },

    disconnectWebSocket: () => {
      const { wsConnection } = get();
      if (wsConnection) {
        wsConnection.close();
        set({ wsConnection: null });
      }
    },

    sendWebSocketMessage: (message) => {
      const { wsConnection } = get();
      if (wsConnection && wsConnection.readyState === WebSocket.OPEN) {
        wsConnection.send(JSON.stringify(message));
      }
    },

    // Handle incoming WebSocket messages
    handleWebSocketMessage: (message: any) => {
      switch (message.type) {
        case 'participant_joined':
          get().addParticipant(message.data);
          break;
        case 'participant_left':
          get().removeParticipant(message.data.userId);
          break;
        case 'participant_muted':
          get().updateParticipant(message.data.userId, { isMuted: message.data.isMuted });
          break;
        case 'room_update':
          if (message.data.room) {
            set({ currentRoom: message.data.room });
          }
          break;
        default:
          console.log('Unknown WebSocket message type:', message.type);
      }
    },

    // Audio actions
    setLocalMuted: (muted) => set({ isLocalMuted: muted }),
    setLocalSpeaking: (speaking) => set({ isLocalSpeaking: speaking }),
    setLocalAudioLevel: (level) => set({ localAudioLevel: level }),

    // Reset
    reset: () => set({
      currentRoom: null,
      currentUserId: null,
      connection: initialConnection,
      isLocalMuted: false,
      isLocalSpeaking: false,
      localAudioLevel: 0,
      wsConnection: null
    })
  }))
);

// Selectors for common use cases
export const useCurrentRoom = () => useVoiceStore(state => state.currentRoom);
export const useConnection = () => useVoiceStore(state => state.connection);
export const useVoiceSettings = () => useVoiceStore(state => state.settings);
export const useParticipants = () => useVoiceStore(state => state.currentRoom?.participants || []);
export const useIsInRoom = () => useVoiceStore(state => !!state.currentRoom);
export const useIsConnected = () => useVoiceStore(state => state.connection.status === 'connected');

// Action hooks
export const useVoiceActions = () => {
  const store = useVoiceStore();
  return {
    joinRoom: store.joinRoom,
    leaveRoom: store.leaveRoom,
    toggleMute: store.toggleMute,
    addParticipant: store.addParticipant,
    removeParticipant: store.removeParticipant,
    updateParticipant: store.updateParticipant,
    connectWebSocket: store.connectWebSocket,
    disconnectWebSocket: store.disconnectWebSocket,
    reset: store.reset,
  };
};