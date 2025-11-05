import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  Platform,
  useWindowDimensions,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, router } from 'expo-router';
import { useThemeStore } from '@/store/themeStore';
import { useAuthStore } from '@/store/authStore';
import { ResponsiveContainer } from '@/components/ResponsiveContainer';
import {
  User,
  Camera,
  Save,
  ArrowLeft,
  Mail,
  Hash,
  Edit3,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';

export default function ProfileEditScreen() {
  const { theme } = useThemeStore();
  const { user, updateProfile } = useAuthStore();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 1024;

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [photoURL, setPhotoURL] = useState(user?.photoURL || '');
  const [isLoading, setIsLoading] = useState(false);

  const displayNameRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);

  const handleSave = async () => {
    if (!displayName.trim()) {
      Alert.alert('エラー', '表示名を入力してください');
      return;
    }

    if (!email.trim()) {
      Alert.alert('エラー', 'メールアドレスを入力してください');
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      Alert.alert('エラー', '有効なメールアドレスを入力してください');
      return;
    }

    try {
      setIsLoading(true);

      // Update profile in store
      updateProfile({
        displayName: displayName.trim(),
        email: email.trim(),
        photoURL: photoURL || undefined,
      });

      Alert.alert('成功', 'プロフィールが更新されました', [
        { text: 'OK', onPress: () => router.back() }
      ]);
    } catch (error) {
      console.error('Profile update error:', error);
      Alert.alert('エラー', 'プロフィールの更新に失敗しました');
    } finally {
      setIsLoading(false);
    }
  };

  const handleImagePicker = async () => {
    try {
      // Request permission
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      
      if (permissionResult.granted === false) {
        Alert.alert('権限が必要です', 'フォトライブラリへのアクセス権限が必要です');
        return;
      }

      // Launch image picker
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        setPhotoURL(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Image picker error:', error);
      Alert.alert('エラー', '画像の選択に失敗しました');
    }
  };

  const renderInputField = (
    icon: React.ReactNode,
    label: string,
    value: string,
    onChangeText: (text: string) => void,
    placeholder: string,
    ref?: React.RefObject<TextInput>,
    keyboardType?: 'default' | 'email-address',
    autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'
  ) => (
    <View style={[styles.inputContainer, { backgroundColor: theme.card }]}>
      <View style={styles.inputHeader}>
        {icon}
        <Text style={[styles.inputLabel, { color: theme.text }]}>{label}</Text>
      </View>
      <TextInput
        ref={ref}
        style={[styles.textInput, { color: theme.text, borderColor: theme.border }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
      />
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'プロフィール編集',
          headerStyle: {
            backgroundColor: theme.background,
          },
          headerTitleStyle: {
            color: theme.text,
            fontWeight: 'bold',
          },
          headerTintColor: theme.text,
          headerLeft: () => (
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.headerButton}
            >
              <ArrowLeft size={24} color={theme.text} />
            </TouchableOpacity>
          ),
          headerRight: () => (
            <TouchableOpacity
              onPress={handleSave}
              style={[styles.saveHeaderButton, { backgroundColor: theme.primary }]}
              disabled={isLoading}
            >
              <Save size={20} color="white" />
            </TouchableOpacity>
          ),
        }}
      />

      <ResponsiveContainer maxWidth={isDesktop ? 600 : 800}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Profile Picture Section */}
          <View style={styles.profilePictureSection}>
            <View style={[styles.profilePictureContainer, { borderColor: theme.border }]}>
              {photoURL ? (
                <Image source={{ uri: photoURL }} style={styles.profilePicture} />
              ) : (
                <View style={[styles.profilePicturePlaceholder, { backgroundColor: theme.card }]}>
                  <User size={40} color={theme.textSecondary} />
                </View>
              )}
              <TouchableOpacity
                style={[styles.cameraButton, { backgroundColor: theme.primary }]}
                onPress={handleImagePicker}
              >
                <Camera size={16} color="white" />
              </TouchableOpacity>
            </View>
            <Text style={[styles.profilePictureText, { color: theme.textSecondary }]}>
              タップして写真を変更
            </Text>
          </View>

          {/* Form Fields */}
          <View style={styles.formSection}>
            {renderInputField(
              <Edit3 size={20} color={theme.textSecondary} />,
              '表示名',
              displayName,
              setDisplayName,
              '表示名を入力してください',
              displayNameRef,
              'default',
              'words'
            )}

            {renderInputField(
              <Mail size={20} color={theme.textSecondary} />,
              'メールアドレス',
              email,
              setEmail,
              'メールアドレスを入力してください',
              emailRef,
              'email-address',
              'none'
            )}
          </View>

          {/* Save Button */}
          <View style={styles.buttonSection}>
            <TouchableOpacity
              style={[
                styles.saveButton,
                { backgroundColor: theme.primary },
                isLoading && styles.saveButtonDisabled
              ]}
              onPress={handleSave}
              disabled={isLoading}
            >
              <Save size={20} color="white" style={styles.saveButtonIcon} />
              <Text style={styles.saveButtonText}>
                {isLoading ? '保存中...' : '変更を保存'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Info Section */}
          <View style={[styles.infoSection, { backgroundColor: theme.card }]}>
            <Text style={[styles.infoText, { color: theme.textSecondary }]}>
              プロフィール情報は他のユーザーに表示されます。プライバシー設定で公開範囲を調整できます。
            </Text>
          </View>
        </ScrollView>
      </ResponsiveContainer>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerButton: {
    padding: 8,
  },
  saveHeaderButton: {
    padding: 8,
    borderRadius: 8,
    marginRight: 8,
  },
  scrollContent: {
    padding: 16,
  },
  profilePictureSection: {
    alignItems: 'center',
    marginBottom: 32,
  },
  profilePictureContainer: {
    position: 'relative',
    marginBottom: 8,
  },
  profilePicture: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  profilePicturePlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  cameraButton: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  profilePictureText: {
    fontSize: 14,
    textAlign: 'center',
  },
  formSection: {
    marginBottom: 32,
  },
  inputContainer: {
    marginBottom: 16,
    borderRadius: 12,
    padding: 16,
  },
  inputHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  textInput: {
    fontSize: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  buttonSection: {
    marginBottom: 24,
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    shadowColor: '#9333EA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonIcon: {
    marginRight: 8,
  },
  saveButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  infoSection: {
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
  },
  infoText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
});