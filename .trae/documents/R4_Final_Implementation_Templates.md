# R4: 実行結果 - 最終実装テンプレート

## 段階的実装スケジュール

### Phase 1: 基盤セットアップ (Week 1)
- [ ] BytePlus RTC アカウント・認証設定
- [ ] データベーススキーマ作成
- [ ] 基本API エンドポイント実装
- [ ] 認証・権限管理

### Phase 2: コア機能実装 (Week 2-3)
- [ ] 音声ルーム作成・参加機能
- [ ] タイマー連動・自動Join/Leave
- [ ] WebSocket リアルタイム通信
- [ ] 基本UI コンポーネント

### Phase 3: 品質向上 (Week 4)
- [ ] エラーハンドリング・復旧機能
- [ ] 音声品質最適化
- [ ] デバイス切替対応
- [ ] E2E テスト

### Phase 4: 運用準備 (Week 5)
- [ ] 監視・ログ設定
- [ ] パフォーマンス最適化
- [ ] セキュリティ監査
- [ ] 本番デプロイ

## 実装ファイル構成

```
PomoMate-ByteRTC/
├── backend/
│   ├── src/
│   │   ├── services/
│   │   │   ├── byteplusRTC.ts      # BytePlus RTC SDK ラッパー
│   │   │   ├── roomManager.ts      # ルーム管理サービス
│   │   │   └── tokenService.ts     # トークン発行サービス
│   │   ├── routes/
│   │   │   └── voice.ts            # 音声関連API
│   │   ├── websocket/
│   │   │   └── voiceHandler.ts     # WebSocket ハンドラー
│   │   └── middleware/
│   │       └── auth.ts             # 認証ミドルウェア
│   ├── .env.example                # 環境変数テンプレート
│   └── package.json
├── src/
│   ├── hooks/
│   │   └── useVoiceRoom.ts         # 音声ルーム管理フック
│   ├── components/
│   │   ├── VoiceRoom.tsx           # 音声ルームコンポーネント
│   │   └── VoiceControls.tsx       # 音声操作UI
│   ├── services/
│   │   └── voiceService.ts         # 音声サービス
│   └── store/
│       └── voiceStore.ts           # 音声状態管理
├── docs/
│   ├── SETUP.md                    # セットアップガイド
│   ├── API.md                      # API仕様書
│   └── RUNBOOK.md                  # 運用手順書
└── tests/
    ├── e2e/
    │   └── voice.test.ts           # E2Eテスト
    └── unit/
        └── voiceService.test.ts    # ユニットテスト
```

## 実装コード例

### 1. BytePlus RTC サービス (backend/src/services/byteplusRTC.ts)

```typescript
import crypto from 'crypto';

interface RTCConfig {
  appId: string;
  appKey: string;
  secretKey: string;
  region: string;
}

interface TokenRequest {
  roomId: string;
  userId: string;
  expireTime?: number;
}

export class BytePlusRTCService {
  private config: RTCConfig;

  constructor(config: RTCConfig) {
    this.config = config;
  }

  /**
   * RTC参加用トークンを生成
   */
  async generateToken(request: TokenRequest): Promise<string> {
    const { roomId, userId, expireTime = 3600 } = request;
    
    // TODO: 実際のBytePlus RTC SDK実装
    // 現在はモックトークンを返す
    const payload = {
      appId: this.config.appId,
      roomId,
      userId,
      exp: Math.floor(Date.now() / 1000) + expireTime,
    };

    // 簡易的なJWT風トークン生成（実際はBytePlus SDK使用）
    const token = this.createMockToken(payload);
    
    return token;
  }

  /**
   * ルーム作成
   */
  async createRoom(roomId: string, maxParticipants: number = 8): Promise<void> {
    // TODO: BytePlus RTC API呼び出し
    console.log(`Creating room: ${roomId}, max: ${maxParticipants}`);
  }

  /**
   * ルーム削除
   */
  async deleteRoom(roomId: string): Promise<void> {
    // TODO: BytePlus RTC API呼び出し
    console.log(`Deleting room: ${roomId}`);
  }

  private createMockToken(payload: any): string {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto
      .createHmac('sha256', this.config.secretKey)
      .update(`${header}.${body}`)
      .digest('base64url');
    
    return `${header}.${body}.${signature}`;
  }
}
```

### 2. ルーム管理サービス (backend/src/services/roomManager.ts)

```typescript
import { supabase } from '../lib/supabase';
import { BytePlusRTCService } from './byteplusRTC';

interface VoiceRoom {
  id: string;
  teamId: string;
  sessionId: string;
  maxParticipants: number;
  createdAt: Date;
  closedAt?: Date;
}

interface Participant {
  userId: string;
  roomId: string;
  joinedAt: Date;
  leftAt?: Date;
  isMuted: boolean;
}

export class RoomManager {
  constructor(private rtcService: BytePlusRTCService) {}

  /**
   * 音声ルーム作成
   */
  async createVoiceRoom(teamId: string, sessionId: string): Promise<VoiceRoom> {
    const roomId = `room_${teamId}_${Date.now()}`;
    
    // BytePlus RTC ルーム作成
    await this.rtcService.createRoom(roomId, 8);
    
    // データベースに記録
    const { data, error } = await supabase
      .from('voice_rooms')
      .insert({
        id: roomId,
        team_id: teamId,
        session_id: sessionId,
        max_participants: 8,
        created_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;
    
    return {
      id: data.id,
      teamId: data.team_id,
      sessionId: data.session_id,
      maxParticipants: data.max_participants,
      createdAt: new Date(data.created_at),
    };
  }

  /**
   * ユーザーをルームに参加させる
   */
  async joinRoom(roomId: string, userId: string): Promise<string> {
    // 参加者数チェック
    const { count } = await supabase
      .from('participants')
      .select('*', { count: 'exact' })
      .eq('room_id', roomId)
      .is('left_at', null);

    if (count && count >= 8) {
      throw new Error('Room is full');
    }

    // RTC トークン生成
    const token = await this.rtcService.generateToken({
      roomId,
      userId,
      expireTime: 7200, // 2時間
    });

    // 参加記録
    await supabase
      .from('participants')
      .insert({
        user_id: userId,
        room_id: roomId,
        joined_at: new Date().toISOString(),
        is_muted: false,
      });

    return token;
  }

  /**
   * ルームから退室
   */
  async leaveRoom(roomId: string, userId: string): Promise<void> {
    await supabase
      .from('participants')
      .update({ left_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .eq('user_id', userId)
      .is('left_at', null);
  }

  /**
   * ルーム閉鎖
   */
  async closeRoom(roomId: string): Promise<void> {
    // 全参加者を退室させる
    await supabase
      .from('participants')
      .update({ left_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .is('left_at', null);

    // ルーム閉鎖
    await supabase
      .from('voice_rooms')
      .update({ closed_at: new Date().toISOString() })
      .eq('id', roomId);

    // BytePlus RTC ルーム削除
    await this.rtcService.deleteRoom(roomId);
  }

  /**
   * アクティブな参加者一覧取得
   */
  async getActiveParticipants(roomId: string): Promise<Participant[]> {
    const { data, error } = await supabase
      .from('participants')
      .select('*')
      .eq('room_id', roomId)
      .is('left_at', null);

    if (error) throw error;

    return data.map(p => ({
      userId: p.user_id,
      roomId: p.room_id,
      joinedAt: new Date(p.joined_at),
      leftAt: p.left_at ? new Date(p.left_at) : undefined,
      isMuted: p.is_muted,
    }));
  }
}
```

### 3. 音声API ルート (backend/src/routes/voice.ts)

```typescript
import { Hono } from 'hono';
import { RoomManager } from '../services/roomManager';
import { BytePlusRTCService } from '../services/byteplusRTC';
import { authMiddleware } from '../middleware/auth';

const voice = new Hono();

// BytePlus RTC サービス初期化
const rtcService = new BytePlusRTCService({
  appId: process.env.BYTEPLUS_APP_ID!,
  appKey: process.env.BYTEPLUS_APP_KEY!,
  secretKey: process.env.BYTEPLUS_SECRET_KEY!,
  region: process.env.BYTEPLUS_REGION || 'ap-southeast-1',
});

const roomManager = new RoomManager(rtcService);

// 認証ミドルウェア適用
voice.use('*', authMiddleware);

/**
 * 音声セッション開始
 */
voice.post('/session/start', async (c) => {
  try {
    const { teamId, sessionId, userId } = await c.req.json();
    
    // 音声ルーム作成
    const room = await roomManager.createVoiceRoom(teamId, sessionId);
    
    // 作成者を自動参加
    const token = await roomManager.joinRoom(room.id, userId);
    
    return c.json({
      success: true,
      data: {
        roomId: room.id,
        token,
        maxParticipants: room.maxParticipants,
      },
    });
  } catch (error) {
    console.error('Failed to start voice session:', error);
    return c.json({ success: false, error: error.message }, 500);
  }
});

/**
 * ルーム参加
 */
voice.post('/room/:roomId/join', async (c) => {
  try {
    const roomId = c.req.param('roomId');
    const { userId } = await c.req.json();
    
    const token = await roomManager.joinRoom(roomId, userId);
    
    return c.json({
      success: true,
      data: { token },
    });
  } catch (error) {
    console.error('Failed to join room:', error);
    return c.json({ success: false, error: error.message }, 500);
  }
});

/**
 * ルーム退室
 */
voice.post('/room/:roomId/leave', async (c) => {
  try {
    const roomId = c.req.param('roomId');
    const { userId } = await c.req.json();
    
    await roomManager.leaveRoom(roomId, userId);
    
    return c.json({ success: true });
  } catch (error) {
    console.error('Failed to leave room:', error);
    return c.json({ success: false, error: error.message }, 500);
  }
});

/**
 * セッション終了
 */
voice.post('/session/:sessionId/end', async (c) => {
  try {
    const sessionId = c.req.param('sessionId');
    
    // セッションに関連するルームを取得
    const { data: rooms } = await supabase
      .from('voice_rooms')
      .select('id')
      .eq('session_id', sessionId)
      .is('closed_at', null);
    
    // 全ルームを閉鎖
    for (const room of rooms || []) {
      await roomManager.closeRoom(room.id);
    }
    
    return c.json({ success: true });
  } catch (error) {
    console.error('Failed to end session:', error);
    return c.json({ success: false, error: error.message }, 500);
  }
});

/**
 * ルーム状態取得
 */
voice.get('/room/:roomId/status', async (c) => {
  try {
    const roomId = c.req.param('roomId');
    
    const participants = await roomManager.getActiveParticipants(roomId);
    
    return c.json({
      success: true,
      data: {
        participantCount: participants.length,
        participants: participants.map(p => ({
          userId: p.userId,
          joinedAt: p.joinedAt,
          isMuted: p.isMuted,
        })),
      },
    });
  } catch (error) {
    console.error('Failed to get room status:', error);
    return c.json({ success: false, error: error.message }, 500);
  }
});

export default voice;
```

### 4. 音声ルームフック (src/hooks/useVoiceRoom.ts)

```typescript
import { useState, useEffect, useCallback } from 'react';
import { voiceService } from '../services/voiceService';

interface VoiceRoomState {
  isConnected: boolean;
  isJoining: boolean;
  isMuted: boolean;
  participants: Participant[];
  currentSpeaker?: string;
  error?: string;
}

interface Participant {
  userId: string;
  isMuted: boolean;
  isSpeaking: boolean;
}

export const useVoiceRoom = (teamId: string, userId: string) => {
  const [state, setState] = useState<VoiceRoomState>({
    isConnected: false,
    isJoining: false,
    isMuted: false,
    participants: [],
  });

  const [roomId, setRoomId] = useState<string | null>(null);

  /**
   * 音声ルーム参加
   */
  const joinRoom = useCallback(async (sessionId: string) => {
    setState(prev => ({ ...prev, isJoining: true, error: undefined }));
    
    try {
      const result = await voiceService.startSession(teamId, sessionId, userId);
      setRoomId(result.roomId);
      
      // TODO: BytePlus RTC SDK でルーム参加
      // await RTCEngine.joinRoom(result.roomId, result.token);
      
      setState(prev => ({
        ...prev,
        isConnected: true,
        isJoining: false,
      }));
    } catch (error) {
      setState(prev => ({
        ...prev,
        isJoining: false,
        error: error.message,
      }));
    }
  }, [teamId, userId]);

  /**
   * 音声ルーム退室
   */
  const leaveRoom = useCallback(async () => {
    if (!roomId) return;
    
    try {
      await voiceService.leaveRoom(roomId, userId);
      
      // TODO: BytePlus RTC SDK でルーム退室
      // await RTCEngine.leaveRoom();
      
      setState(prev => ({
        ...prev,
        isConnected: false,
        participants: [],
        currentSpeaker: undefined,
      }));
      setRoomId(null);
    } catch (error) {
      setState(prev => ({ ...prev, error: error.message }));
    }
  }, [roomId, userId]);

  /**
   * ミュート切り替え
   */
  const toggleMute = useCallback(async () => {
    try {
      // TODO: BytePlus RTC SDK でミュート切り替え
      // await RTCEngine.muteLocalAudio(!state.isMuted);
      
      setState(prev => ({ ...prev, isMuted: !prev.isMuted }));
    } catch (error) {
      setState(prev => ({ ...prev, error: error.message }));
    }
  }, [state.isMuted]);

  /**
   * 参加者状態更新
   */
  const updateParticipants = useCallback((participants: Participant[]) => {
    setState(prev => ({ ...prev, participants }));
  }, []);

  /**
   * 話者変更通知
   */
  const onSpeakerChanged = useCallback((speakerId: string) => {
    setState(prev => ({ ...prev, currentSpeaker: speakerId }));
  }, []);

  // WebSocket接続でリアルタイム更新
  useEffect(() => {
    if (!roomId) return;

    const ws = voiceService.connectWebSocket(roomId);
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      switch (data.type) {
        case 'participants_updated':
          updateParticipants(data.participants);
          break;
        case 'speaker_changed':
          onSpeakerChanged(data.speakerId);
          break;
      }
    };

    return () => {
      ws.close();
    };
  }, [roomId, updateParticipants, onSpeakerChanged]);

  return {
    ...state,
    roomId,
    joinRoom,
    leaveRoom,
    toggleMute,
  };
};
```

### 5. 音声ルームコンポーネント (src/components/VoiceRoom.tsx)

```tsx
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react-native';
import { useVoiceRoom } from '../hooks/useVoiceRoom';

interface VoiceRoomProps {
  teamId: string;
  userId: string;
  sessionId: string;
  isBreakTime: boolean;
  remainingTime: number;
}

export const VoiceRoom: React.FC<VoiceRoomProps> = ({
  teamId,
  userId,
  sessionId,
  isBreakTime,
  remainingTime,
}) => {
  const {
    isConnected,
    isJoining,
    isMuted,
    participants,
    currentSpeaker,
    error,
    joinRoom,
    leaveRoom,
    toggleMute,
  } = useVoiceRoom(teamId, userId);

  // 休憩時間開始時に自動参加
  React.useEffect(() => {
    if (isBreakTime && !isConnected && !isJoining) {
      joinRoom(sessionId);
    }
  }, [isBreakTime, isConnected, isJoining, joinRoom, sessionId]);

  // 休憩時間終了時に自動退室
  React.useEffect(() => {
    if (!isBreakTime && isConnected) {
      leaveRoom();
    }
  }, [isBreakTime, isConnected, leaveRoom]);

  if (!isBreakTime) {
    return null; // 休憩時間以外は非表示
  }

  return (
    <View style={styles.container}>
      {/* ヘッダー */}
      <View style={styles.header}>
        <Text style={styles.title}>休憩中の音声通話</Text>
        <Text style={styles.timer}>
          残り {Math.floor(remainingTime / 60)}:{(remainingTime % 60).toString().padStart(2, '0')}
        </Text>
      </View>

      {/* 接続状態 */}
      {isJoining && (
        <Text style={styles.status}>音声ルームに接続中...</Text>
      )}
      
      {error && (
        <Text style={styles.error}>{error}</Text>
      )}

      {/* 参加者一覧 */}
      {isConnected && (
        <View style={styles.participants}>
          <Text style={styles.participantsTitle}>
            参加者 ({participants.length}人)
          </Text>
          {participants.map((participant) => (
            <View key={participant.userId} style={styles.participant}>
              <Text style={[
                styles.participantName,
                currentSpeaker === participant.userId && styles.speaking
              ]}>
                {participant.userId}
              </Text>
              {participant.isMuted && (
                <MicOff size={16} color="#666" />
              )}
              {currentSpeaker === participant.userId && (
                <View style={styles.speakingIndicator} />
              )}
            </View>
          ))}
        </View>
      )}

      {/* 操作ボタン */}
      {isConnected && (
        <View style={styles.controls}>
          <TouchableOpacity
            style={[styles.button, isMuted && styles.mutedButton]}
            onPress={toggleMute}
          >
            {isMuted ? (
              <MicOff size={24} color="#fff" />
            ) : (
              <Mic size={24} color="#fff" />
            )}
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.button, styles.leaveButton]}
            onPress={leaveRoom}
          >
            <Text style={styles.buttonText}>退室</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 16,
    margin: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  timer: {
    fontSize: 14,
    color: '#666',
    fontFamily: 'monospace',
  },
  status: {
    textAlign: 'center',
    color: '#666',
    marginBottom: 12,
  },
  error: {
    textAlign: 'center',
    color: '#e74c3c',
    marginBottom: 12,
  },
  participants: {
    marginBottom: 16,
  },
  participantsTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#333',
    marginBottom: 8,
  },
  participant: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  participantName: {
    flex: 1,
    fontSize: 14,
    color: '#666',
  },
  speaking: {
    color: '#2ecc71',
    fontWeight: '500',
  },
  speakingIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2ecc71',
    marginLeft: 8,
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  button: {
    backgroundColor: '#3498db',
    borderRadius: 8,
    padding: 12,
    minWidth: 60,
    alignItems: 'center',
  },
  mutedButton: {
    backgroundColor: '#e74c3c',
  },
  leaveButton: {
    backgroundColor: '#95a5a6',
  },
  buttonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
});
```

## 実行手順

### 1. 環境セットアップ
```bash
# 環境変数設定
cp .env.example .env
# .envファイルを編集してBytePlus RTC認証情報を設定

# 依存関係インストール
npm install

# データベースセットアップ
npm run db:setup
```

### 2. 開発サーバー起動
```bash
# バックエンド起動
npm run dev:server

# フロントエンド起動（別ターミナル）
npx expo start --tunnel
```

### 3. 基本動作確認
```bash
# API テスト
curl -X POST http://localhost:3000/api/voice/session/start \
  -H "Content-Type: application/json" \
  -d '{"teamId":"test","sessionId":"session1","userId":"user1"}'

# E2E テスト実行
npm run test:e2e
```

## 次のステップ

1. **BytePlus RTC SDK統合**: 実際のSDKに置き換え
2. **UI/UX改善**: デザインシステム適用
3. **パフォーマンス最適化**: メモリ使用量・通信量削減
4. **セキュリティ強化**: 認証・認可の詳細実装
5. **監視・運用**: メトリクス収集・アラート設定

**実装完了 → 次: 段階的機能拡張とユーザーフィードバック収集**