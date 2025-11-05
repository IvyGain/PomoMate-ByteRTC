import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  Alert,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@/store/authStore';
import { useProfileStore } from '@/store/profileStore';

export default function ProfileScreen() {
  const { user } = useAuthStore();
  const { 
    profile, 
    isLoading, 
    updateProfile, 
    uploadAvatar, 
    loadProfile 
  } = useProfileStore();

  const [displayName, setDisplayName] = useState('');
  const [userId, setUserId] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (user) {
      loadProfile(user.id);
    }
  }, [user]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setUserId(profile.userId || '');
      setAvatarUri(profile.avatarUrl || null);
    }
  }, [profile]);

  const handleImagePicker = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      
      if (permissionResult.granted === false) {
        Alert.alert('権限が必要です', 'フォトライブラリへのアクセス権限が必要です。');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        setIsUploading(true);
        try {
          const uploadedUrl = await uploadAvatar(result.assets[0].uri);
          setAvatarUri(uploadedUrl);
        } catch (error) {
          console.error('Avatar upload error:', error);
          Alert.alert('エラー', 'アバター画像のアップロードに失敗しました。');
        } finally {
          setIsUploading(false);
        }
      }
    } catch (error) {
      console.error('Image picker error:', error);
      Alert.alert('エラー', '画像の選択に失敗しました。');
    }
  };

  const handleSave = async () => {
    if (!user) return;

    if (!displayName.trim()) {
      Alert.alert('エラー', '表示名を入力してください。');
      return;
    }

    if (!userId.trim()) {
      Alert.alert('エラー', 'ユーザーIDを入力してください。');
      return;
    }

    // ユーザーIDの形式チェック（英数字とアンダースコアのみ）
    const userIdRegex = /^[a-zA-Z0-9_]+$/;
    if (!userIdRegex.test(userId)) {
      Alert.alert('エラー', 'ユーザーIDは英数字とアンダースコアのみ使用できます。');
      return;
    }

    setIsSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        userId: userId.trim(),
        avatarUrl: avatarUri,
      });
      
      Alert.alert('成功', 'プロフィールを更新しました。', [
        { text: 'OK', onPress: () => router.back() }
      ]);
    } catch (error) {
      console.error('Profile update error:', error);
      Alert.alert('エラー', 'プロフィールの更新に失敗しました。');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#1a1a1a' }}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#007AFF" />
          <Text style={{ color: '#fff', marginTop: 16 }}>プロフィールを読み込み中...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#1a1a1a' }}>
      <ScrollView style={{ flex: 1 }}>
        {/* Header */}
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 20,
          paddingVertical: 16,
          borderBottomWidth: 1,
          borderBottomColor: '#333',
        }}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={{
            fontSize: 18,
            fontWeight: '600',
            color: '#fff',
          }}>
            プロフィール設定
          </Text>
          <TouchableOpacity
            onPress={handleSave}
            disabled={isSaving}
            style={{
              backgroundColor: isSaving ? '#555' : '#007AFF',
              paddingHorizontal: 16,
              paddingVertical: 8,
              borderRadius: 8,
            }}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={{ color: '#fff', fontWeight: '600' }}>保存</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Avatar Section */}
        <View style={{
          alignItems: 'center',
          paddingVertical: 32,
        }}>
          <TouchableOpacity
            onPress={handleImagePicker}
            disabled={isUploading}
            style={{
              position: 'relative',
              marginBottom: 16,
            }}
          >
            <View style={{
              width: 120,
              height: 120,
              borderRadius: 60,
              backgroundColor: '#333',
              justifyContent: 'center',
              alignItems: 'center',
              overflow: 'hidden',
            }}>
              {avatarUri ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={{ width: 120, height: 120 }}
                  resizeMode="cover"
                />
              ) : (
                <Ionicons name="person" size={48} color="#666" />
              )}
              
              {isUploading && (
                <View style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundColor: 'rgba(0,0,0,0.7)',
                  justifyContent: 'center',
                  alignItems: 'center',
                }}>
                  <ActivityIndicator size="large" color="#007AFF" />
                </View>
              )}
            </View>
            
            <View style={{
              position: 'absolute',
              bottom: 0,
              right: 0,
              backgroundColor: '#007AFF',
              width: 36,
              height: 36,
              borderRadius: 18,
              justifyContent: 'center',
              alignItems: 'center',
              borderWidth: 3,
              borderColor: '#1a1a1a',
            }}>
              <Ionicons name="camera" size={18} color="#fff" />
            </View>
          </TouchableOpacity>
          
          <Text style={{
            color: '#666',
            fontSize: 14,
            textAlign: 'center',
          }}>
            タップしてアバター画像を変更
          </Text>
        </View>

        {/* Form Section */}
        <View style={{ paddingHorizontal: 20 }}>
          {/* Display Name */}
          <View style={{ marginBottom: 24 }}>
            <Text style={{
              color: '#fff',
              fontSize: 16,
              fontWeight: '600',
              marginBottom: 8,
            }}>
              表示名
            </Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="表示名を入力"
              placeholderTextColor="#666"
              style={{
                backgroundColor: '#333',
                color: '#fff',
                paddingHorizontal: 16,
                paddingVertical: 12,
                borderRadius: 8,
                fontSize: 16,
              }}
              maxLength={50}
            />
            <Text style={{
              color: '#666',
              fontSize: 12,
              marginTop: 4,
            }}>
              他のユーザーに表示される名前です
            </Text>
          </View>

          {/* User ID */}
          <View style={{ marginBottom: 24 }}>
            <Text style={{
              color: '#fff',
              fontSize: 16,
              fontWeight: '600',
              marginBottom: 8,
            }}>
              ユーザーID
            </Text>
            <TextInput
              value={userId}
              onChangeText={setUserId}
              placeholder="user_id"
              placeholderTextColor="#666"
              style={{
                backgroundColor: '#333',
                color: '#fff',
                paddingHorizontal: 16,
                paddingVertical: 12,
                borderRadius: 8,
                fontSize: 16,
              }}
              maxLength={30}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={{
              color: '#666',
              fontSize: 12,
              marginTop: 4,
            }}>
              英数字とアンダースコアのみ使用可能です
            </Text>
          </View>

          {/* User Info */}
          <View style={{
            backgroundColor: '#2a2a2a',
            padding: 16,
            borderRadius: 8,
            marginBottom: 32,
          }}>
            <Text style={{
              color: '#fff',
              fontSize: 16,
              fontWeight: '600',
              marginBottom: 8,
            }}>
              アカウント情報
            </Text>
            <View style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}>
              <Text style={{ color: '#666' }}>メールアドレス</Text>
              <Text style={{ color: '#fff' }}>{user?.email || 'N/A'}</Text>
            </View>
            <View style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
            }}>
              <Text style={{ color: '#666' }}>登録日</Text>
              <Text style={{ color: '#fff' }}>
                {user?.createdAt ? new Date(user.createdAt).toLocaleDateString('ja-JP') : 'N/A'}
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}