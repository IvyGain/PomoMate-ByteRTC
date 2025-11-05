import React from 'react';
import { View, StyleSheet, ScrollView, useWindowDimensions, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemeStore } from '@/store/themeStore';
import { useTimerStore } from '@/store/timerStore';
import { useVoiceStore } from '@/store/voiceStore';
import { Timer } from '@/components/Timer';
import ProfileHeader from '@/components/ProfileHeader';
import { ResponsiveContainer } from '@/components/ResponsiveContainer';
import VoiceRoomComponent from '@/components/VoiceRoom/VoiceRoomComponent';

export default function HomeScreen() {
  const { theme } = useThemeStore();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 1024;
  
  const { isTeamSession, currentTeamSessionId } = useTimerStore();
  const { isInRoom: isInVoiceRoom } = useVoiceStore();
  
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['bottom']}>
      <ResponsiveContainer maxWidth={isDesktop ? 900 : 800}>
        <ScrollView 
          contentContainerStyle={[
            styles.scrollContent,
            isDesktop && styles.desktopScrollContent
          ]}
          showsVerticalScrollIndicator={false}
        >
          <ProfileHeader />
          
          <View style={[
            styles.timerContainer,
            isDesktop && styles.desktopTimerContainer
          ]}>
            <Timer />
          </View>

          {/* Voice Room Component - Show when in team session */}
          {isTeamSession && currentTeamSessionId && (
            <View style={[
              styles.voiceRoomContainer,
              isDesktop && styles.desktopVoiceRoomContainer
            ]}>
              <VoiceRoomComponent
                roomId={`team-${currentTeamSessionId}`}
                sessionId={currentTeamSessionId}
                autoJoin={true}
                autoCreate={true}
              />
            </View>
          )}
        </ScrollView>
      </ResponsiveContainer>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  desktopScrollContent: {
    paddingVertical: 24,
  },
  timerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 20,
  },
  desktopTimerContainer: {
    paddingVertical: 40,
  },
  voiceRoomContainer: {
    marginTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  desktopVoiceRoomContainer: {
    marginTop: 32,
    paddingHorizontal: 24,
  },
});