import React from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  SafeAreaView, 
  ActivityIndicator,
  Alert,
  Image
} from 'react-native';
import { useAuthStore } from '@/store/authStore';
import { useTheme } from '@/hooks/useTheme';
import { useGoogleAuth } from '@/hooks/useGoogleAuth';

export default function LoginScreen() {
  const { loginWithGoogle, isLoading, error, clearError, initialize } = useAuthStore();
  const { theme } = useTheme();
  const { signInWithGoogle, isReady } = useGoogleAuth();

  // Initialize auth service on component mount
  React.useEffect(() => {
    initialize();
  }, [initialize]);

  React.useEffect(() => {
    if (error) {
      Alert.alert('エラー', error, [
        { text: 'OK', onPress: clearError }
      ]);
    }
  }, [error, clearError]);

  const handleGoogleLogin = async () => {
    try {
      await loginWithGoogle(signInWithGoogle);
    } catch (error) {
      console.error('Google login error:', error);
    }
  };

  const handleDemoLogin = async () => {
    try {
      // For demo purposes, we'll create a mock user
      // In a real app, you might want to have a separate demo auth flow
      Alert.alert('デモログイン', 'デモ機能は開発中です。Googleログインをご利用ください。');
    } catch (error) {
      console.error('Demo login error:', error);
    }
  };
  
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <Image 
            source={{ uri: 'https://images.unsplash.com/photo-1611224885990-ab7363d7f2a9?q=80&w=200&auto=format&fit=crop' }} 
            style={styles.logo} 
          />
          <Text style={[styles.appName, { color: theme.text }]}>PomoMate</Text>
          <Text style={[styles.tagline, { color: theme.textSecondary }]}>
            集中力を高め、生産性を向上させる
          </Text>
        </View>
        
        <View style={styles.formContainer}>
          <TouchableOpacity 
            style={[styles.googleButton, { backgroundColor: '#fff' }]}
            onPress={handleGoogleLogin}
            disabled={isLoading || !isReady}
          >
            {isLoading ? (
              <ActivityIndicator color="#000" />
            ) : (
              <>
                <Image
                  source={{ uri: 'https://cdn.cdnlogo.com/logos/g/35/google-icon.svg' }}
                  style={styles.googleIcon}
                />
                <Text style={styles.googleButtonText}>Googleでログイン</Text>
              </>
            )}
          </TouchableOpacity>
          
          <View style={styles.divider}>
            <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
            <Text style={[styles.dividerText, { color: theme.textSecondary }]}>または</Text>
            <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
          </View>
          
          <TouchableOpacity 
            style={[styles.demoButton, { backgroundColor: theme.card }]}
            onPress={handleDemoLogin}
            disabled={isLoading}
          >
            <Text style={[styles.demoButtonText, { color: theme.text }]}>
              デモアカウントでログイン
            </Text>
          </TouchableOpacity>
          
          <Text style={[styles.infoText, { color: theme.textSecondary }]}>
            Googleアカウントでログインすることで、{'\n'}
            利用規約とプライバシーポリシーに同意したものとみなされます。
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 60,
  },
  logo: {
    width: 100,
    height: 100,
    borderRadius: 20,
    marginBottom: 16,
  },
  appName: {
    fontSize: 32,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  tagline: {
    fontSize: 16,
    textAlign: 'center',
  },
  formContainer: {
    width: '100%',
  },
  googleButton: {
    height: 56,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  googleIcon: {
    width: 24,
    height: 24,
    marginRight: 12,
  },
  googleButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: '600',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    paddingHorizontal: 16,
    fontSize: 14,
  },
  demoButton: {
    height: 56,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  demoButtonText: {
    fontSize: 16,
    fontWeight: '500',
  },
  infoText: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
});