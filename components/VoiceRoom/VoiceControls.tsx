import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface VoiceControlsProps {
  isConnected: boolean;
  isConnecting?: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  connectionQuality: 'excellent' | 'good' | 'poor' | 'bad' | 'very_bad' | 'down';
  onToggleMute: () => void;
  onLeaveRoom: () => void;
  onSwitchAudioDevice?: (device: 'speaker' | 'earpiece' | 'bluetooth') => void;
  error?: string | null;
  lastError?: { timestamp: number; error: string; context: string } | null;
  onClearError?: () => void;
}

const VoiceControls: React.FC<VoiceControlsProps> = ({
  isConnected,
  isConnecting = false,
  isMuted,
  isSpeaking,
  audioLevel,
  connectionQuality,
  onToggleMute,
  onLeaveRoom,
  onSwitchAudioDevice,
  error,
  lastError,
  onClearError,
}) => {
  const getConnectionColor = () => {
    switch (connectionQuality) {
      case 'excellent':
        return '#10B981';
      case 'good':
        return '#3B82F6';
      case 'poor':
        return '#F59E0B';
      case 'bad':
      case 'very_bad':
        return '#EF4444';
      case 'down':
        return '#6B7280';
      default:
        return '#6B7280';
    }
  };

  const getConnectionText = () => {
    switch (connectionQuality) {
      case 'excellent':
        return '優秀';
      case 'good':
        return '良好';
      case 'poor':
        return '不良';
      case 'bad':
        return '悪い';
      case 'very_bad':
        return '非常に悪い';
      case 'down':
        return '切断';
      default:
        return '不明';
    }
  };

  const handleLeaveRoom = () => {
    Alert.alert(
      '音声ルームを退出',
      '音声ルームから退出しますか？',
      [
        {
          text: 'キャンセル',
          style: 'cancel',
        },
        {
          text: '退出',
          style: 'destructive',
          onPress: onLeaveRoom,
        },
      ]
    );
  };

  const handleAudioDeviceSwitch = () => {
    if (!onSwitchAudioDevice) return;
    
    Alert.alert(
      '音声デバイス選択',
      '使用する音声デバイスを選択してください',
      [
        {
          text: 'スピーカー',
          onPress: () => onSwitchAudioDevice('speaker'),
        },
        {
          text: '受話器',
          onPress: () => onSwitchAudioDevice('earpiece'),
        },
        {
          text: 'Bluetooth',
          onPress: () => onSwitchAudioDevice('bluetooth'),
        },
        {
          text: 'キャンセル',
          style: 'cancel',
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* Connection Status */}
      <View style={styles.statusContainer}>
        <View style={styles.connectionStatus}>
          <View
            style={[
              styles.connectionDot,
              { backgroundColor: isConnected ? getConnectionColor() : '#6B7280' },
            ]}
          />
          <Text style={styles.connectionText}>
            {isConnecting ? '接続中...' : isConnected ? `接続中 (${getConnectionText()})` : '切断中'}
          </Text>
        </View>

        {/* Audio Level Indicator */}
        {isConnected && isSpeaking && (
          <View style={styles.audioLevelContainer}>
            <Text style={styles.audioLevelText}>音量: {Math.round(audioLevel)}%</Text>
            <View style={styles.audioLevelBar}>
              <View
                style={[
                  styles.audioLevelFill,
                  { width: `${Math.min(100, audioLevel)}%` },
                ]}
              />
            </View>
          </View>
        )}
      </View>

      {/* Control Buttons */}
      <View style={styles.controlsContainer}>
        {/* Mute Toggle Button */}
        <TouchableOpacity
          style={[
            styles.controlButton,
            styles.muteButton,
            isMuted && styles.mutedButton,
          ]}
          onPress={onToggleMute}
          disabled={!isConnected}
        >
          <Ionicons
            name={isMuted ? 'mic-off' : 'mic'}
            size={24}
            color={isMuted ? '#EF4444' : '#FFFFFF'}
          />
          <Text style={[styles.buttonText, isMuted && styles.mutedButtonText]}>
            {isMuted ? 'ミュート中' : 'ミュート'}
          </Text>
        </TouchableOpacity>

        {/* Audio Device Switch Button */}
        {onSwitchAudioDevice && (
          <TouchableOpacity
            style={[styles.controlButton, styles.deviceButton]}
            onPress={handleAudioDeviceSwitch}
            disabled={!isConnected}
          >
            <Ionicons name="volume-high-outline" size={24} color="#FFFFFF" />
            <Text style={styles.buttonText}>
              デバイス
            </Text>
          </TouchableOpacity>
        )}

        {/* Leave Room Button */}
        <TouchableOpacity
          style={[styles.controlButton, styles.leaveButton]}
          onPress={handleLeaveRoom}
        >
          <Ionicons name="exit-outline" size={24} color="#EF4444" />
          <Text style={[styles.buttonText, styles.leaveButtonText]}>
            退出
          </Text>
        </TouchableOpacity>
      </View>

      {/* Speaking Indicator */}
      {isConnected && isSpeaking && (
        <View style={styles.speakingIndicator}>
          <View style={styles.speakingDot} />
          <Text style={styles.speakingText}>話し中...</Text>
        </View>
      )}

      {/* Error Display */}
      {error && (
        <View style={styles.errorContainer}>
          <View style={styles.errorHeader}>
            <Ionicons name="alert-circle-outline" size={20} color="#EF4444" />
            <Text style={styles.errorText}>エラー</Text>
            {onClearError && (
              <TouchableOpacity onPress={onClearError} style={styles.clearErrorButton}>
                <Ionicons name="close" size={16} color="#EF4444" />
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.errorMessage}>{error}</Text>
          {lastError && (
            <Text style={styles.errorContext}>
              {lastError.context} - {new Date(lastError.timestamp).toLocaleTimeString()}
            </Text>
          )}
        </View>
      )}

      {/* Disconnected Warning */}
      {!isConnected && !isConnecting && (
        <View style={styles.warningContainer}>
          <Ionicons name="warning-outline" size={20} color="#F59E0B" />
          <Text style={styles.warningText}>
            音声接続が切断されています
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#1F2937',
    borderRadius: 16,
    padding: 16,
  },
  statusContainer: {
    marginBottom: 16,
  },
  connectionStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  connectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  connectionText: {
    fontSize: 14,
    color: '#D1D5DB',
    fontWeight: '500',
  },
  audioLevelContainer: {
    marginTop: 8,
  },
  audioLevelText: {
    fontSize: 12,
    color: '#9CA3AF',
    marginBottom: 4,
  },
  audioLevelBar: {
    height: 4,
    backgroundColor: '#374151',
    borderRadius: 2,
    overflow: 'hidden',
  },
  audioLevelFill: {
    height: '100%',
    backgroundColor: '#22C55E',
    borderRadius: 2,
  },
  controlsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  controlButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#374151',
    borderWidth: 1,
    borderColor: '#4B5563',
  },
  muteButton: {
    backgroundColor: '#1F2937',
  },
  mutedButton: {
    backgroundColor: '#7F1D1D',
    borderColor: '#EF4444',
  },
  deviceButton: {
    backgroundColor: '#1F2937',
    borderColor: '#6366F1',
  },
  leaveButton: {
    backgroundColor: '#1F2937',
    borderColor: '#EF4444',
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    marginLeft: 8,
  },
  mutedButtonText: {
    color: '#EF4444',
  },
  leaveButtonText: {
    color: '#EF4444',
  },
  speakingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#065F46',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#22C55E',
  },
  speakingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
    marginRight: 8,
  },
  speakingText: {
    fontSize: 14,
    color: '#22C55E',
    fontWeight: '500',
  },
  warningContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#78350F',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  warningText: {
    fontSize: 14,
    color: '#F59E0B',
    fontWeight: '500',
    marginLeft: 8,
  },
  errorContainer: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: '#7F1D1D',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  errorText: {
    fontSize: 14,
    color: '#EF4444',
    fontWeight: '600',
    flex: 1,
    marginLeft: 8,
  },
  clearErrorButton: {
    padding: 4,
  },
  errorMessage: {
    fontSize: 13,
    color: '#FCA5A5',
    lineHeight: 18,
  },
  errorContext: {
    fontSize: 11,
    color: '#FCA5A5',
    marginTop: 4,
    opacity: 0.8,
  },
});

export default VoiceControls;