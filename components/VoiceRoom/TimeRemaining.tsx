import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTimerStore } from '../../store/timerStore';
import { Ionicons } from '@expo/vector-icons';

interface TimeRemainingProps {
  showMode?: boolean;
  compact?: boolean;
}

const TimeRemaining: React.FC<TimeRemainingProps> = ({
  showMode = true,
  compact = false,
}) => {
  const {
    timeRemaining,
    currentMode,
    isRunning,
    isTeamSession,
    currentTeamSessionId,
    getTeamSession,
  } = useTimerStore();

  const teamSession = currentTeamSessionId ? getTeamSession(currentTeamSessionId) : null;

  const formatTime = (seconds: number): string => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const getModeInfo = () => {
    switch (currentMode) {
      case 'focus':
        return {
          name: '集中時間',
          icon: 'timer-outline' as const,
          color: '#EF4444',
          bgColor: '#7F1D1D',
        };
      case 'shortBreak':
        return {
          name: '短い休憩',
          icon: 'cafe-outline' as const,
          color: '#22C55E',
          bgColor: '#065F46',
        };
      case 'longBreak':
        return {
          name: '長い休憩',
          icon: 'bed-outline' as const,
          color: '#3B82F6',
          bgColor: '#1E3A8A',
        };
      default:
        return {
          name: '不明',
          icon: 'help-outline' as const,
          color: '#6B7280',
          bgColor: '#374151',
        };
    }
  };

  const modeInfo = getModeInfo();
  const progress = (() => {
    const totalTime = (() => {
      switch (currentMode) {
        case 'focus':
          return useTimerStore.getState().focusDuration * 60;
        case 'shortBreak':
          return useTimerStore.getState().shortBreakDuration * 60;
        case 'longBreak':
          return useTimerStore.getState().longBreakDuration * 60;
        default:
          return 25 * 60;
      }
    })();
    return Math.max(0, Math.min(1, (totalTime - timeRemaining) / totalTime));
  })();

  if (compact) {
    return (
      <View style={styles.compactContainer}>
        <View style={[styles.compactModeIndicator, { backgroundColor: modeInfo.bgColor }]}>
          <Ionicons name={modeInfo.icon} size={16} color={modeInfo.color} />
        </View>
        <Text style={styles.compactTime}>{formatTime(timeRemaining)}</Text>
        {isRunning && (
          <View style={styles.compactRunningIndicator}>
            <View style={styles.compactRunningDot} />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.modeContainer}>
          <View style={[styles.modeIcon, { backgroundColor: modeInfo.bgColor }]}>
            <Ionicons name={modeInfo.icon} size={20} color={modeInfo.color} />
          </View>
          {showMode && (
            <Text style={styles.modeText}>{modeInfo.name}</Text>
          )}
        </View>

        {/* Team session indicator */}
        {isTeamSession && teamSession && (
          <View style={styles.teamIndicator}>
            <Ionicons name="people" size={16} color="#3B82F6" />
            <Text style={styles.teamText}>チーム</Text>
          </View>
        )}
      </View>

      {/* Time Display */}
      <View style={styles.timeContainer}>
        <Text style={[styles.timeText, { color: modeInfo.color }]}>
          {formatTime(timeRemaining)}
        </Text>
        
        {/* Status indicator */}
        <View style={styles.statusContainer}>
          {isRunning ? (
            <View style={styles.runningIndicator}>
              <View style={[styles.runningDot, { backgroundColor: modeInfo.color }]} />
              <Text style={styles.statusText}>実行中</Text>
            </View>
          ) : (
            <View style={styles.pausedIndicator}>
              <Ionicons name="pause" size={16} color="#6B7280" />
              <Text style={styles.statusText}>一時停止</Text>
            </View>
          )}
        </View>
      </View>

      {/* Progress Bar */}
      <View style={styles.progressContainer}>
        <View style={styles.progressBar}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${progress * 100}%`,
                backgroundColor: modeInfo.color,
              },
            ]}
          />
        </View>
        <Text style={styles.progressText}>
          {Math.round(progress * 100)}% 完了
        </Text>
      </View>

      {/* Team session info */}
      {isTeamSession && teamSession && (
        <View style={styles.teamInfo}>
          <Text style={styles.teamSessionName}>{teamSession.name}</Text>
          <Text style={styles.participantCount}>
            {teamSession.participants.length} 人が参加中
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modeIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  modeText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  teamIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#1E3A8A',
    borderRadius: 8,
  },
  teamText: {
    fontSize: 12,
    color: '#3B82F6',
    marginLeft: 4,
    fontWeight: '500',
  },
  timeContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  timeText: {
    fontSize: 48,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginBottom: 8,
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  runningIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  runningDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  pausedIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusText: {
    fontSize: 14,
    color: '#9CA3AF',
    fontWeight: '500',
  },
  progressContainer: {
    marginBottom: 12,
  },
  progressBar: {
    height: 6,
    backgroundColor: '#374151',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
    color: '#9CA3AF',
    textAlign: 'center',
  },
  teamInfo: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#374151',
    alignItems: 'center',
  },
  teamSessionName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  participantCount: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  // Compact styles
  compactContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1F2937',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  compactModeIndicator: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  compactTime: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    fontFamily: 'monospace',
    flex: 1,
  },
  compactRunningIndicator: {
    marginLeft: 8,
  },
  compactRunningDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22C55E',
  },
});

export default TimeRemaining;