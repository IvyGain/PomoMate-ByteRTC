import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Alert, Text, TouchableOpacity } from 'react-native';
import { useVoiceStore } from '../../store/voiceStore';
import { useVoiceRoom } from '../../hooks/useVoiceRoom';
import ParticipantList from './ParticipantList';
import VoiceControls from './VoiceControls';
import TimeRemaining from './TimeRemaining';

interface VoiceRoomComponentProps {
  roomId?: string;
  sessionId?: string;
  teamId?: string;
  userId?: string;
  userName?: string;
  autoJoin?: boolean;
  autoCreate?: boolean;
  breakDuration?: number;
  onRoomJoined?: () => void;
  onRoomLeft?: () => void;
  onRoomCreated?: (roomData: any) => void;
  onError?: (error: string) => void;
}

const VoiceRoomComponent: React.FC<VoiceRoomComponentProps> = ({
  roomId,
  sessionId,
  teamId,
  userId,
  userName,
  autoJoin = false,
  autoCreate = false,
  breakDuration = 900,
  onRoomJoined,
  onRoomLeft,
  onRoomCreated,
  onError
}) => {
  const {
    currentRoom,
    connection,
    isLocalMuted,
    isLocalSpeaking,
    localAudioLevel
  } = useVoiceStore();

  const {
    initializeRTC,
    joinRoom,
    leaveRoom,
    toggleMute,
    switchAudioDevice,
    createRoom,
    createAndJoinRoom,
    isInitialized,
    isConnecting,
    error: rtcError,
    lastError,
    clearError
  } = useVoiceRoom();

  const hasAutoJoined = useRef(false);

  // Initialize RTC SDK on component mount
  useEffect(() => {
    const init = async () => {
      try {
        await initializeRTC();
      } catch (error) {
        console.error('Failed to initialize RTC:', error);
        onError?.(error instanceof Error ? error.message : 'RTC initialization failed');
      }
    };

    init();
  }, [initializeRTC, onError]);

  // Auto-create or auto-join room if specified
  useEffect(() => {
    if (
      isInitialized &&
      !hasAutoJoined.current &&
      !currentRoom
    ) {
      if (autoCreate && teamId && userId) {
        // Auto-create and join new room
        hasAutoJoined.current = true;
        handleCreateAndJoinRoom();
      } else if (autoJoin && roomId && (sessionId || userId)) {
        // Auto-join existing room
        hasAutoJoined.current = true;
        handleJoinRoom();
      }
    }
  }, [isInitialized, autoJoin, autoCreate, roomId, sessionId, teamId, userId, currentRoom]);

  // Handle RTC errors
  useEffect(() => {
    if (rtcError) {
      onError?.(rtcError);
      Alert.alert('音声ルームエラー', rtcError);
    }
  }, [rtcError, onError]);

  const handleCreateAndJoinRoom = async () => {
    if (!teamId || !userId) {
      const error = 'Team ID and User ID are required to create room';
      onError?.(error);
      return;
    }

    try {
      const success = await createAndJoinRoom(teamId, userId, userName, breakDuration);
      if (success) {
        onRoomJoined?.();
        onRoomCreated?.({ teamId, userId, breakDuration });
      } else {
        onError?.('Failed to create and join room');
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to create and join room';
      onError?.(errorMessage);
      Alert.alert('ルーム作成エラー', errorMessage);
    }
  };

  const handleJoinRoom = async () => {
    if (!roomId) {
      const error = 'Room ID is required';
      onError?.(error);
      return;
    }

    const userIdToUse = userId || sessionId;
    if (!userIdToUse) {
      const error = 'User ID or Session ID is required';
      onError?.(error);
      return;
    }

    try {
      const success = await joinRoom(roomId, userIdToUse, userName);
      if (success) {
        onRoomJoined?.();
      } else {
        onError?.('Failed to join room');
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to join room';
      onError?.(errorMessage);
      Alert.alert('参加エラー', errorMessage);
    }
  };

  const handleLeaveRoom = async () => {
    try {
      await leaveRoom();
      onRoomLeft?.();
      hasAutoJoined.current = false;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to leave room';
      onError?.(errorMessage);
      Alert.alert('退出エラー', errorMessage);
    }
  };

  const handleToggleMute = async () => {
    try {
      await toggleMute();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to toggle mute';
      onError?.(errorMessage);
      Alert.alert('ミュートエラー', errorMessage);
    }
  };

  const handleSwitchAudioDevice = async (device: 'speaker' | 'earpiece' | 'bluetooth') => {
    try {
      await switchAudioDevice(device);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to switch audio device';
      onError?.(errorMessage);
      Alert.alert('音声デバイスエラー', errorMessage);
    }
  };

  const handleClearError = () => {
    clearError();
  };



  return (
    <View style={styles.container}>
      {!isInitialized && (
        <View style={styles.initializingContainer}>
          <Text style={styles.initializingText}>音声システムを初期化中...</Text>
        </View>
      )}

      {isInitialized && !currentRoom && (
        <View style={styles.joinContainer}>
          <Text style={styles.statusText}>ルームに参加していません</Text>
          
          {/* Create new room button */}
          {teamId && userId && (
            <TouchableOpacity
              style={[styles.button, styles.createButton]}
              onPress={handleCreateAndJoinRoom}
              disabled={isConnecting}
            >
              <Text style={styles.buttonText}>
                {isConnecting ? '作成中...' : '新しいルームを作成'}
              </Text>
            </TouchableOpacity>
          )}
          
          {/* Join existing room button */}
          {roomId && (
            <TouchableOpacity
              style={[styles.button, styles.joinButton]}
              onPress={handleJoinRoom}
              disabled={isConnecting}
            >
              <Text style={styles.buttonText}>
                {isConnecting ? '参加中...' : 'ルームに参加'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {currentRoom && (
        <>
          <View style={styles.header}>
            <TimeRemaining />
          </View>
          
          <View style={styles.participantContainer}>
            <ParticipantList 
              participants={currentRoom.participants}
              currentUserId={currentRoom.sessionId}
            />
          </View>
          
          <View style={styles.controls}>
            <VoiceControls
              isConnected={connection.status === 'connected'}
              isConnecting={isConnecting}
              isMuted={isLocalMuted}
              isSpeaking={isLocalSpeaking}
              audioLevel={localAudioLevel}
              connectionQuality={connection.quality}
              onToggleMute={handleToggleMute}
              onLeaveRoom={handleLeaveRoom}
              onSwitchAudioDevice={handleSwitchAudioDevice}
              error={rtcError}
              lastError={lastError}
              onClearError={handleClearError}
            />
          </View>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a1a',
    padding: 16,
  },
  header: {
    marginBottom: 20,
  },
  participantContainer: {
    flex: 1,
    marginBottom: 20,
  },
  controls: {
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  initializingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  initializingText: {
    color: '#fff',
    fontSize: 16,
  },
  joinContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  statusText: {
    color: '#fff',
    fontSize: 16,
    marginBottom: 20,
    textAlign: 'center',
  },
  button: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    marginVertical: 8,
    minWidth: 200,
  },
  createButton: {
    backgroundColor: '#4CAF50',
  },
  joinButton: {
    backgroundColor: '#2196F3',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
});

export default VoiceRoomComponent;