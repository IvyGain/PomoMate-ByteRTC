import { useState, useCallback, useRef, useEffect } from 'react';
import { Platform } from 'react-native';
import { useVoiceStore } from '../store/voiceStore';
import { 
  createRTCEngine, 
  RTCEngine, 
  RTCEngineConfig, 
  JoinRoomConfig, 
  AudioProfile,
  ConnectionState,
  NetworkQuality,
  RoomState
} from '../services/byteplusRTC';

export const useVoiceRoom = () => {
  const [isInitialized, setIsInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [lastError, setLastError] = useState<{ timestamp: number; error: string; context: string } | null>(null);
  const rtcEngineRef = useRef<RTCEngine | null>(null);
  const tokenRef = useRef<{ token: string; expireTime: number; roomId: string } | null>(null);
  const tokenRefreshTimeoutRef = useRef<number | null>(null);
  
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

      // Create RTC engine
      const rtcEngine = createRTCEngine();
      rtcEngineRef.current = rtcEngine;

      // Initialize with configuration
      const config: RTCEngineConfig = {
        appId: process.env.EXPO_PUBLIC_BYTEPLUS_APP_ID || 'mock-app-id',
        logLevel: __DEV__ ? 'info' : 'warn',
        audioScenario: 'communication',
        audioProfile: settings.audioQuality === 'high' ? 'high_quality' : 'standard',
      };

      await rtcEngine.initialize(config);

      // Set up event listeners
      setupRTCEventListeners(rtcEngine);

      // Set audio profile based on settings
      const audioProfile: AudioProfile = {
        quality: settings.audioQuality,
        noiseSuppress: settings.noiseSuppress,
        echoCancellation: true,
        autoGainControl: true,
      };
      await rtcEngine.setAudioProfile(audioProfile);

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
        userName: userInfo?.userName || `User ${userId}`,
        isHost: false,
        isMuted: userInfo?.isMuted || false,
        isSpeaking: false,
        joinedAt: new Date(),
      });
    });

    // User left room
    rtcEngine.on('onUserLeft', (userId: string, reason: number) => {
      console.log('User left:', userId, 'reason:', reason);
      removeParticipant(userId);
    });

    // Audio volume indication
    rtcEngine.on('onAudioVolumeIndication', (speakers: Array<{ userId: string; volume: number }>) => {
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
    rtcEngine.on('onConnectionStateChanged', (state: ConnectionState) => {
      console.log('Connection state changed:', state);
      updateConnection({ status: state });
    });

    // Network quality
    rtcEngine.on('onNetworkQuality', (quality: NetworkQuality) => {
      console.log('Network quality:', quality);
      updateConnection({ quality });
    });

    // Room state changed
    rtcEngine.on('onRoomStateChanged', (roomId: string, state: RoomState) => {
      console.log('Room state changed:', roomId, state);
      // Handle room state changes if needed
    });

    // Error events
    rtcEngine.on('onError', (errorCode: number, errorMessage: string) => {
      console.error('RTC Error:', errorCode, errorMessage);
      setError(`RTC Error ${errorCode}: ${errorMessage}`);
      updateConnection({ lastError: errorMessage });
    });

    // Warning events
    rtcEngine.on('onWarning', (warningCode: number, warningMessage: string) => {
      console.warn('RTC Warning:', warningCode, warningMessage);
    });
  }, [currentUserId, addParticipant, removeParticipant, updateParticipant, setLocalAudioLevel, setLocalSpeaking, updateConnection]);

  // Error handling and logging
  const logError = useCallback((error: string, context: string, details?: any) => {
    const timestamp = Date.now();
    const errorInfo = { timestamp, error, context };
    
    setLastError(errorInfo);
    setError(error);
    
    console.error(`[VoiceRoom] ${context}:`, error);
    if (details) {
      console.error(`[VoiceRoom] Details:`, details);
    }
    
    // Log to analytics or crash reporting service here
    // Example: Analytics.logError(context, error, details);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setLastError(null);
  }, []);

  // Token management functions
  const requestRTCToken = useCallback(async (roomId: string, userId: string, role: 'host' | 'guest' = 'guest') => {
    try {
      // Use tRPC client to generate token
      const response = await fetch('/api/trpc/voice.generateToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          json: { roomId, userId, role }
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      if (!data.result?.data?.success) {
        throw new Error(data.result?.data?.error || 'Failed to get RTC token');
      }

      return data.result.data.data;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown token request error';
      logError(errorMessage, 'Token Request', { roomId, userId, role });
      throw error;
    }
  }, [logError]);

  // Create new voice room session
  const createRoom = useCallback(async (teamId: string, userId: string, breakDuration: number = 900) => {
    try {
      const response = await fetch('/api/trpc/voice.startSession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          json: { teamId, userId, breakDuration }
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      if (!data.result?.data?.success) {
        throw new Error(data.result?.data?.error || 'Failed to create room');
      }

      return data.result.data.data;
    } catch (err) {
      console.error('Failed to create room:', err);
      throw err;
    }
  }, []);

  // Join existing room via backend
  const joinRoomBackend = useCallback(async (roomId: string, userId: string, userName?: string) => {
    try {
      const response = await fetch('/api/trpc/voice.joinRoom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          json: { roomId, userId, userName }
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      if (!data.result?.data?.success) {
        throw new Error(data.result?.data?.error || 'Failed to join room');
      }

      return data.result.data.data;
    } catch (err) {
      console.error('Failed to join room via backend:', err);
      throw err;
    }
  }, []);

  // Leave room via backend
  const leaveRoomBackend = useCallback(async (roomId: string, userId: string) => {
    try {
      const response = await fetch('/api/trpc/voice.leaveRoom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          json: { roomId, userId }
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      if (!data.result?.data?.success) {
        throw new Error(data.result?.data?.error || 'Failed to leave room');
      }

      return data.result.data.data;
    } catch (err) {
      console.error('Failed to leave room via backend:', err);
      throw err;
    }
  }, []);

  const scheduleTokenRefresh = useCallback((expireTime: number, roomId: string, userId: string) => {
    // Clear existing timeout
    if (tokenRefreshTimeoutRef.current) {
      clearTimeout(tokenRefreshTimeoutRef.current);
    }

    // Schedule refresh 5 minutes before expiration
    const refreshTime = (expireTime * 1000) - Date.now() - (5 * 60 * 1000);
    
    if (refreshTime > 0) {
      tokenRefreshTimeoutRef.current = setTimeout(async () => {
        try {
          console.log('Refreshing RTC token...');
          const tokenData = await requestRTCToken(roomId, userId);
          tokenRef.current = {
            token: tokenData.token,
            expireTime: tokenData.expireTime,
            roomId: tokenData.roomId
          };
          
          // Schedule next refresh
          scheduleTokenRefresh(tokenData.expireTime, roomId, userId);
          console.log('RTC token refreshed successfully');
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown token refresh error';
          logError(`Token refresh failed: ${errorMessage}`, 'Token Refresh', { roomId, userId });
        }
      }, refreshTime);
    }
  }, [requestRTCToken]);

  // Join voice room
  const joinRoom = useCallback(async (roomId: string, userId: string, userName?: string): Promise<boolean> => {
    if (!isInitialized || !rtcEngineRef.current) {
      logError('RTC not initialized', 'Join Room', { roomId, userId });
      return false;
    }

    try {
      setIsConnecting(true);
      clearError();
      updateConnection({ status: 'connecting' });

      // First, join the room via backend to register participation
      await joinRoomBackend(roomId, userId, userName);

      // Get RTC token from backend
      const tokenData = await requestRTCToken(roomId, userId);
      const { token, roomId: byteplusRoomId, expireTime } = tokenData;

      // Store token for refresh
      tokenRef.current = {
        token,
        expireTime,
        roomId: byteplusRoomId
      };

      // Schedule token refresh
      scheduleTokenRefresh(expireTime, roomId, userId);

      // Join RTC room with proper configuration
      const joinConfig: JoinRoomConfig = {
        roomId: byteplusRoomId,
        userId,
        token,
        userInfo: {
          userName: userName || `User ${userId}`,
          extraInfo: JSON.stringify({ sessionId: roomId })
        }
      };

      await rtcEngineRef.current.joinRoom(joinConfig);

      // Enable local audio
      await rtcEngineRef.current.enableLocalAudio(true);
      
      // Set initial mute state
      await rtcEngineRef.current.muteLocalAudio(settings.defaultMuted);
      setLocalMuted(settings.defaultMuted);

      // Update store state
      setCurrentRoom({
        id: roomId,
        sessionId: roomId,
        byteplusRoomId,
        participants: [],
        isActive: true,
        createdAt: new Date(),
        maxParticipants: 8,
        settings: {
          audioOnly: true,
          noiseSuppress: settings.noiseSuppress,
          autoJoin: settings.autoJoin,
        },
      });
      setCurrentUserId(userId);

      // Connect WebSocket for real-time sync
      connectWebSocket(roomId, userId);

      updateConnection({ status: 'connected' });
      
      console.log('Successfully joined room:', roomId);
      setIsConnecting(false);
      return true;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to join room';
      logError(errorMessage, 'Join Room', { roomId, userId, error: err });
      updateConnection({ status: 'failed', lastError: errorMessage });
      setIsConnecting(false);
      return false;
    } finally {
      setIsConnecting(false);
    }
  }, [isInitialized, settings, updateConnection, setCurrentRoom, setCurrentUserId, setLocalMuted, connectWebSocket, logError, requestRTCToken, scheduleTokenRefresh, joinRoomBackend]);

  // Leave voice room
  const leaveRoom = useCallback(async () => {
    if (!rtcEngineRef.current) return;

    const currentRoomId = currentRoom?.id;
    const currentUserId = useVoiceStore.getState().currentUserId;

    try {
      clearError();
      
      // Clear token refresh timeout
      if (tokenRefreshTimeoutRef.current) {
        clearTimeout(tokenRefreshTimeoutRef.current);
        tokenRefreshTimeoutRef.current = null;
      }
      
      // Clear token reference
      tokenRef.current = null;
      
      // Leave RTC room
      await rtcEngineRef.current.leaveRoom();
      
      // Leave room via backend if we have room and user info
      if (currentRoomId && currentUserId) {
        try {
          await leaveRoomBackend(currentRoomId, currentUserId);
        } catch (backendError) {
          console.warn('Failed to leave room via backend:', backendError);
          // Continue with local cleanup even if backend fails
        }
      }
      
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
      logError(errorMessage, 'Leave Room', { error: err });
    }
  }, [currentRoom, setCurrentRoom, setCurrentUserId, setLocalMuted, setLocalSpeaking, setLocalAudioLevel, updateConnection, disconnectWebSocket, logError, clearError, leaveRoomBackend]);

  // Toggle mute
  const toggleMute = useCallback(async () => {
    if (!rtcEngineRef.current || !currentRoom) return;

    try {
      const currentMutedState = useVoiceStore.getState().isLocalMuted;
      const newMutedState = !currentMutedState;
      
      await rtcEngineRef.current.muteLocalAudio(newMutedState);
      setLocalMuted(newMutedState);
      
      console.log('Toggled mute:', newMutedState);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to toggle mute';
      logError(errorMessage, 'Toggle Mute', { currentMuted: useVoiceStore.getState().isLocalMuted, error: err });
    }
  }, [currentRoom, setLocalMuted, logError]);

  // Switch audio device
  const switchAudioDevice = useCallback(async (device: 'speaker' | 'earpiece' | 'bluetooth') => {
    if (!rtcEngineRef.current || !currentRoom) return;

    try {
      await rtcEngineRef.current.switchAudioDevice(device);
      console.log('Switched audio device to:', device);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to switch audio device';
      logError(errorMessage, 'Switch Audio Device', { device, error: err });
    }
  }, [currentRoom, logError]);

  // Get current RTC engine state
  const getRTCState = useCallback(() => {
    if (!rtcEngineRef.current) {
      return {
        connectionState: 'disconnected' as ConnectionState,
        roomState: 'idle' as RoomState,
        isLocalAudioEnabled: false,
        isLocalAudioMuted: false,
      };
    }

    return {
      connectionState: rtcEngineRef.current.getConnectionState(),
      roomState: rtcEngineRef.current.getRoomState(),
      isLocalAudioEnabled: rtcEngineRef.current.isLocalAudioEnabled(),
      isLocalAudioMuted: rtcEngineRef.current.isLocalAudioMuted(),
    };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rtcEngineRef.current) {
        rtcEngineRef.current.destroy().catch(console.error);
      }
    };
  }, []);

  // Create and join a new room in one step
  const createAndJoinRoom = useCallback(async (teamId: string, userId: string, userName?: string, breakDuration: number = 900): Promise<boolean> => {
    try {
      // Create new room session
      const roomData = await createRoom(teamId, userId, breakDuration);
      const { roomId } = roomData;
      
      // Join the newly created room
      const joinSuccess = await joinRoom(roomId, userId, userName);
      
      if (joinSuccess) {
        console.log('Successfully created and joined room:', roomId);
      }
      
      return joinSuccess;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to create and join room';
      logError(errorMessage, 'Create and Join Room', { teamId, userId, error: err });
      return false;
    }
  }, [createRoom, joinRoom, logError]);

  return {
    // State
    isInitialized,
    error,
    isConnecting,
    lastError,
    
    // Actions
    initializeRTC,
    joinRoom,
    leaveRoom,
    toggleMute,
    switchAudioDevice,
    getRTCState,
    clearError,
    
    // Room management
    createRoom,
    createAndJoinRoom,
    joinRoomBackend,
    leaveRoomBackend,
    
    // Token management
    requestRTCToken,
  };
};