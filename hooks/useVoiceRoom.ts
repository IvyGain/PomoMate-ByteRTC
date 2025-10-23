import { useState, useCallback, useRef, useEffect } from 'react';
import { Platform } from 'react-native';
import { useVoiceStore } from '../store/voiceStore';

// BytePlus RTC SDK types (mock implementation for now)
interface RTCEngine {
  initialize: (config: any) => Promise<void>;
  joinRoom: (roomId: string, userId: string, token: string) => Promise<void>;
  leaveRoom: () => Promise<void>;
  enableLocalAudio: (enabled: boolean) => Promise<void>;
  muteLocalAudio: (muted: boolean) => Promise<void>;
  setAudioProfile: (profile: any) => Promise<void>;
  destroy: () => Promise<void>;
  on: (event: string, callback: Function) => void;
  off: (event: string, callback: Function) => void;
}

// Mock BytePlus RTC SDK for development
const createMockRTCEngine = (): RTCEngine => ({
  initialize: async (config) => {
    console.log('Mock RTC: Initialize with config', config);
    await new Promise(resolve => setTimeout(resolve, 1000));
  },
  joinRoom: async (roomId, userId, token) => {
    console.log('Mock RTC: Join room', { roomId, userId, token });
    await new Promise(resolve => setTimeout(resolve, 500));
  },
  leaveRoom: async () => {
    console.log('Mock RTC: Leave room');
    await new Promise(resolve => setTimeout(resolve, 300));
  },
  enableLocalAudio: async (enabled) => {
    console.log('Mock RTC: Enable local audio', enabled);
  },
  muteLocalAudio: async (muted) => {
    console.log('Mock RTC: Mute local audio', muted);
  },
  setAudioProfile: async (profile) => {
    console.log('Mock RTC: Set audio profile', profile);
  },
  destroy: async () => {
    console.log('Mock RTC: Destroy');
  },
  on: (event, callback) => {
    console.log('Mock RTC: Register event listener', event);
  },
  off: (event, callback) => {
    console.log('Mock RTC: Remove event listener', event);
  },
});

export const useVoiceRoom = () => {
  const [isInitialized, setIsInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rtcEngineRef = useRef<RTCEngine | null>(null);
  
  const {
    currentRoom,
    currentUserId,
    settings,
    updateConnection,
    setCurrentRoom,
    setCurrentUserId,
    addParticipant,
    removeParticipant,
    updateParticipant,
    setLocalMuted,
    setLocalSpeaking,
    setLocalAudioLevel,
    connectWebSocket,
    disconnectWebSocket,
  } = useVoiceStore();

  // Initialize RTC SDK
  const initializeRTC = useCallback(async () => {
    if (isInitialized) return;

    try {
      setError(null);
      updateConnection({ status: 'connecting' });

      // Create RTC engine (using mock for now)
      const rtcEngine = createMockRTCEngine();
      rtcEngineRef.current = rtcEngine;

      // Initialize with configuration
      await rtcEngine.initialize({
        appId: process.env.EXPO_PUBLIC_BYTEPLUS_APP_ID || 'mock-app-id',
        audioOnly: true,
        enableAudioVolumeIndication: true,
        audioProfile: settings.audioQuality,
      });

      // Set up event listeners
      setupRTCEventListeners(rtcEngine);

      // Set audio profile based on settings
      await rtcEngine.setAudioProfile({
        quality: settings.audioQuality,
        noiseSuppress: settings.noiseSuppress,
      });

      setIsInitialized(true);
      updateConnection({ status: 'disconnected' });
      
      console.log('RTC SDK initialized successfully');
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to initialize RTC';
      setError(errorMessage);
      updateConnection({ status: 'failed', lastError: errorMessage });
      console.error('RTC initialization error:', err);
    }
  }, [isInitialized, settings, updateConnection]);

  // Setup RTC event listeners
  const setupRTCEventListeners = useCallback((rtcEngine: RTCEngine) => {
    // User joined room
    rtcEngine.on('onUserJoined', (userId: string, userInfo: any) => {
      console.log('User joined:', userId, userInfo);
      addParticipant({
        id: `${userId}-${Date.now()}`,
        userId,
        userName: userInfo.userName || `User ${userId}`,
        isHost: false,
        isMuted: userInfo.isMuted || false,
        isSpeaking: false,
        joinedAt: new Date(),
      });
    });

    // User left room
    rtcEngine.on('onUserLeft', (userId: string) => {
      console.log('User left:', userId);
      removeParticipant(userId);
    });

    // Audio volume indication
    rtcEngine.on('onAudioVolumeIndication', (speakers: any[]) => {
      speakers.forEach(speaker => {
        if (speaker.userId === currentUserId) {
          setLocalAudioLevel(speaker.volume);
          setLocalSpeaking(speaker.volume > 10);
        } else {
          updateParticipant(speaker.userId, {
            audioLevel: speaker.volume,
            isSpeaking: speaker.volume > 10,
          });
        }
      });
    });

    // Connection state changed
    rtcEngine.on('onConnectionStateChanged', (state: string) => {
      console.log('Connection state changed:', state);
      updateConnection({ status: state as any });
    });

    // Network quality
    rtcEngine.on('onNetworkQuality', (quality: string) => {
      updateConnection({ quality: quality as any });
    });

    // Error events
    rtcEngine.on('onError', (errorCode: number, errorMessage: string) => {
      console.error('RTC Error:', errorCode, errorMessage);
      setError(`RTC Error ${errorCode}: ${errorMessage}`);
      updateConnection({ lastError: errorMessage });
    });
  }, [currentUserId, addParticipant, removeParticipant, updateParticipant, setLocalAudioLevel, setLocalSpeaking, updateConnection]);

  // Join voice room
  const joinRoom = useCallback(async (roomId: string, userId: string): Promise<boolean> => {
    if (!isInitialized || !rtcEngineRef.current) {
      throw new Error('RTC not initialized');
    }

    try {
      setError(null);
      updateConnection({ status: 'connecting' });

      // Get RTC token from backend
      const response = await fetch(`${process.env.EXPO_PUBLIC_API_URL}/api/voice/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ roomId, userId }),
      });

      if (!response.ok) {
        throw new Error('Failed to get RTC token');
      }

      const { token, room } = await response.json();

      // Join RTC room
      await rtcEngineRef.current.joinRoom(roomId, userId, token);

      // Enable local audio
      await rtcEngineRef.current.enableLocalAudio(true);
      
      // Set initial mute state
      await rtcEngineRef.current.muteLocalAudio(settings.defaultMuted);
      setLocalMuted(settings.defaultMuted);

      // Update store state
      setCurrentRoom(room);
      setCurrentUserId(userId);

      // Connect WebSocket for real-time sync
      connectWebSocket(roomId, userId);

      updateConnection({ status: 'connected' });
      
      console.log('Successfully joined room:', roomId);
      return true;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to join room';
      setError(errorMessage);
      updateConnection({ status: 'failed', lastError: errorMessage });
      console.error('Join room error:', err);
      return false;
    }
  }, [isInitialized, settings, updateConnection, setCurrentRoom, setCurrentUserId, setLocalMuted, connectWebSocket]);

  // Leave voice room
  const leaveRoom = useCallback(async () => {
    if (!rtcEngineRef.current) return;

    try {
      setError(null);
      
      // Leave RTC room
      await rtcEngineRef.current.leaveRoom();
      
      // Disconnect WebSocket
      disconnectWebSocket();
      
      // Reset store state
      setCurrentRoom(null);
      setCurrentUserId(null);
      setLocalMuted(false);
      setLocalSpeaking(false);
      setLocalAudioLevel(0);
      
      updateConnection({ status: 'disconnected' });
      
      console.log('Successfully left room');
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to leave room';
      setError(errorMessage);
      console.error('Leave room error:', err);
    }
  }, [setCurrentRoom, setCurrentUserId, setLocalMuted, setLocalSpeaking, setLocalAudioLevel, updateConnection, disconnectWebSocket]);

  // Toggle mute
  const toggleMute = useCallback(async () => {
    if (!rtcEngineRef.current || !currentRoom) return;

    try {
      const newMutedState = !useVoiceStore.getState().isLocalMuted;
      
      await rtcEngineRef.current.muteLocalAudio(newMutedState);
      setLocalMuted(newMutedState);
      
      console.log('Toggled mute:', newMutedState);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to toggle mute';
      setError(errorMessage);
      console.error('Toggle mute error:', err);
    }
  }, [currentRoom, setLocalMuted]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rtcEngineRef.current) {
        rtcEngineRef.current.destroy().catch(console.error);
      }
    };
  }, []);

  return {
    isInitialized,
    error,
    initializeRTC,
    joinRoom,
    leaveRoom,
    toggleMute,
  };
};