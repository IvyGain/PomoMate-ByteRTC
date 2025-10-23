import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Alert } from 'react-native';
import { useVoiceStore } from '../../store/voiceStore';
import { useVoiceRoom } from '../../hooks/useVoiceRoom';
import ParticipantList from './ParticipantList';
import VoiceControls from './VoiceControls';
import TimeRemaining from './TimeRemaining';

interface VoiceRoomComponentProps {
  roomId?: string;
  sessionId?: string;
  autoJoin?: boolean;
  onRoomJoined?: () => void;
  onRoomLeft?: () => void;
  onError?: (error: string) => void;
}

const VoiceRoomComponent: React.FC<VoiceRoomComponentProps> = ({
  roomId,
  sessionId,
  autoJoin = false,
  onRoomJoined,
  onRoomLeft,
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
    isInitialized,
    error: rtcError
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

  // Auto-join room if specified
  useEffect(() => {
    if (
      isInitialized &&
      autoJoin &&
      roomId &&
      sessionId &&
      !hasAutoJoined.current &&
      !currentRoom
    ) {
      hasAutoJoined.current = true;
      handleJoinRoom();
    }
  }, [isInitialized, autoJoin, roomId, sessionId, currentRoom]);

  // Handle RTC errors
  useEffect(() => {
    if (rtcError) {
      onError?.(rtcError);
      Alert.alert('音声ルームエラー', rtcError);
    }
  }, [rtcError, onError]);

  const handleJoinRoom = async () => {
    if (!roomId || !sessionId) {
      const error = 'Room ID and Session ID are required';
      onError?.(error);
      return;
    }

    try {
      const success = await joinRoom(roomId, sessionId);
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

  // Don't render if RTC is not initialized
  if (!isInitialized) {
    return null;
  }

  // Don't render if not in a room
  if (!currentRoom) {
    return null;
  }

  return (
    <View style={styles.container}>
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
          isMuted={isLocalMuted}
          isSpeaking={isLocalSpeaking}
          audioLevel={localAudioLevel}
          connectionQuality={connection.quality}
          onToggleMute={handleToggleMute}
          onLeaveRoom={handleLeaveRoom}
        />
      </View>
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
});

export default VoiceRoomComponent;