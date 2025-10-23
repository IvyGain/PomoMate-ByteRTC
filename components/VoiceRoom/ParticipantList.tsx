import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { VoiceParticipant } from '../../store/voiceStore';
import { Ionicons } from '@expo/vector-icons';

interface ParticipantListProps {
  participants: VoiceParticipant[];
  currentUserId?: string;
  maxVisible?: number;
}

const ParticipantList: React.FC<ParticipantListProps> = ({
  participants,
  currentUserId,
  maxVisible = 6
}) => {
  const visibleParticipants = participants.slice(0, maxVisible);
  const remainingCount = Math.max(0, participants.length - maxVisible);

  const renderParticipant = (participant: VoiceParticipant) => {
    const isCurrentUser = participant.userId === currentUserId;
    const speakingIntensity = participant.isSpeaking ? (participant.audioLevel || 0) / 100 : 0;

    return (
      <View
        key={participant.id}
        style={[
          styles.participantItem,
          isCurrentUser && styles.currentUser,
          participant.isSpeaking && styles.speaking,
        ]}
      >
        {/* Avatar with speaking indicator */}
        <View style={styles.avatarContainer}>
          <View
            style={[
              styles.avatar,
              participant.isSpeaking && {
                borderColor: `rgba(34, 197, 94, ${0.3 + speakingIntensity * 0.7})`,
                borderWidth: 3,
              },
            ]}
          >
            <Text style={styles.avatarText}>
              {participant.userName.charAt(0).toUpperCase()}
            </Text>
          </View>
          
          {/* Host indicator */}
          {participant.isHost && (
            <View style={styles.hostBadge}>
              <Ionicons name="crown" size={12} color="#FFD700" />
            </View>
          )}
          
          {/* Mute indicator */}
          {participant.isMuted && (
            <View style={styles.muteBadge}>
              <Ionicons name="mic-off" size={12} color="#EF4444" />
            </View>
          )}
        </View>

        {/* Participant info */}
        <View style={styles.participantInfo}>
          <Text style={[styles.participantName, isCurrentUser && styles.currentUserName]}>
            {participant.userName}
            {isCurrentUser && ' (あなた)'}
          </Text>
          
          {/* Status indicators */}
          <View style={styles.statusContainer}>
            {participant.isSpeaking && (
              <View style={styles.speakingIndicator}>
                <Ionicons name="volume-medium" size={12} color="#22C55E" />
                <Text style={styles.statusText}>話し中</Text>
              </View>
            )}
            
            {participant.isMuted && !participant.isSpeaking && (
              <View style={styles.mutedIndicator}>
                <Ionicons name="mic-off" size={12} color="#EF4444" />
                <Text style={styles.statusText}>ミュート</Text>
              </View>
            )}
          </View>
        </View>

        {/* Audio level indicator */}
        {participant.isSpeaking && participant.audioLevel !== undefined && (
          <View style={styles.audioLevelContainer}>
            <View
              style={[
                styles.audioLevelBar,
                { height: `${Math.max(10, participant.audioLevel)}%` },
              ]}
            />
          </View>
        )}
      </View>
    );
  };

  if (participants.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Ionicons name="people-outline" size={48} color="#6B7280" />
        <Text style={styles.emptyText}>参加者がいません</Text>
        <Text style={styles.emptySubtext}>
          休憩時間になると他の参加者が表示されます
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>参加者 ({participants.length})</Text>
        {participants.length > 0 && (
          <View style={styles.connectionStatus}>
            <View style={styles.connectionDot} />
            <Text style={styles.connectionText}>接続中</Text>
          </View>
        )}
      </View>

      <ScrollView
        style={styles.participantList}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.participantListContent}
      >
        {visibleParticipants.map(renderParticipant)}
        
        {remainingCount > 0 && (
          <View style={styles.moreParticipants}>
            <Text style={styles.moreText}>
              他 {remainingCount} 人の参加者
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  connectionStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  connectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
    marginRight: 6,
  },
  connectionText: {
    fontSize: 12,
    color: '#22C55E',
  },
  participantList: {
    flex: 1,
  },
  participantListContent: {
    paddingBottom: 16,
  },
  participantItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginBottom: 8,
    backgroundColor: '#2A2A2A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3A3A3A',
  },
  currentUser: {
    backgroundColor: '#1E3A8A',
    borderColor: '#3B82F6',
  },
  speaking: {
    backgroundColor: '#1F2937',
    borderColor: '#22C55E',
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#4B5563',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  hostBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#1F2937',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFD700',
  },
  muteBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#1F2937',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#EF4444',
  },
  participantInfo: {
    flex: 1,
  },
  participantName: {
    fontSize: 16,
    fontWeight: '500',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  currentUserName: {
    color: '#60A5FA',
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  speakingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  mutedIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusText: {
    fontSize: 12,
    color: '#9CA3AF',
    marginLeft: 4,
  },
  audioLevelContainer: {
    width: 4,
    height: 30,
    backgroundColor: '#374151',
    borderRadius: 2,
    justifyContent: 'flex-end',
    marginLeft: 8,
  },
  audioLevelBar: {
    width: '100%',
    backgroundColor: '#22C55E',
    borderRadius: 2,
    minHeight: 2,
  },
  moreParticipants: {
    padding: 12,
    alignItems: 'center',
    backgroundColor: '#2A2A2A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3A3A3A',
    borderStyle: 'dashed',
  },
  moreText: {
    fontSize: 14,
    color: '#9CA3AF',
    fontStyle: 'italic',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '500',
    color: '#9CA3AF',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
  },
});

export default ParticipantList;