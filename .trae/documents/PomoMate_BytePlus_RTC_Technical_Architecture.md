# PomoMate BytePlus RTC音声通話機能 技術アーキテクチャ設計書

## 1. Architecture design

```mermaid
graph TD
    A[React Native App] --> B[Voice Room Hook]
    B --> C[BytePlus RTC SDK]
    A --> D[Timer Store]
    A --> E[WebSocket Client]
    
    E --> F[Node.js/Hono Server]
    F --> G[RTC Token Service]
    F --> H[Room Manager]
    F --> I[WebSocket Handler]
    
    G --> J[BytePlus RTC Service]
    F --> K[Firebase Auth]
    F --> L[Push Notification Service]
    
    subgraph "Frontend Layer"
        A
        B
        D
    end
    
    subgraph "Backend Layer"
        F
        G
        H
        I
    end
    
    subgraph "External Services"
        J
        K
        L
    end
```

## 2. Technology Description

- **Frontend**: React Native@0.79 + Expo@53 + TypeScript + Zustand
- **Backend**: Node.js@22 + Hono@4 + WebSocket + TypeScript
- **RTC Service**: BytePlus RTC SDK
- **Authentication**: Firebase Auth
- **Database**: Supabase (PostgreSQL)
- **Notification**: Expo Push Notifications
- **Monitoring**: 内蔵ログ + メトリクス収集

## 3. Route definitions

| Route | Purpose |
|-------|---------|
| /(tabs)/index | メインタイマー画面、音声ルーム統合UI |
| /(tabs)/settings | 音声設定画面、デバイス管理、プライバシー設定 |
| /(tabs)/social | チーム管理画面、参加者一覧、ルーム設定 |
| /voice-room | 音声ルーム専用画面（フルスクリーン時） |
| /voice-settings | 詳細音声設定画面 |

## 4. API definitions

### 4.1 Core API

**休憩セッション開始**
```
POST /api/session/start
```

Request:
| Param Name | Param Type | isRequired | Description |
|------------|------------|------------|-------------|
| teamId | string | true | チームID |
| userId | string | true | ユーザーID |
| breakDuration | number | true | 休憩時間（秒） |

Response:
| Param Name | Param Type | Description |
|------------|------------|-------------|
| roomId | string | 作成された音声ルームID |
| sessionId | string | 休憩セッションID |
| participants | array | 参加予定者リスト |

**RTC参加トークン発行**
```
POST /api/rtc/token
```

Request:
| Param Name | Param Type | isRequired | Description |
|------------|------------|------------|-------------|
| roomId | string | true | 音声ルームID |
| userId | string | true | ユーザーID |
| role | string | true | 参加者ロール（host/guest） |

Response:
| Param Name | Param Type | Description |
|------------|------------|-------------|
| token | string | BytePlus RTC参加トークン |
| expireTime | number | トークン有効期限 |
| serverUrl | string | RTC接続サーバーURL |

**休憩セッション終了**
```
POST /api/session/end
```

Request:
| Param Name | Param Type | isRequired | Description |
|------------|------------|------------|-------------|
| sessionId | string | true | 休憩セッションID |
| userId | string | true | ユーザーID |

Response:
| Param Name | Param Type | Description |
|------------|------------|-------------|
| success | boolean | 終了処理成功フラグ |
| duration | number | 実際の通話時間（秒） |

**リアルタイム通信**
```
WebSocket /api/realtime
```

Events:
- `session:started` - 休憩セッション開始通知
- `participant:joined` - 参加者Join通知
- `participant:left` - 参加者Leave通知
- `time:remaining` - 残り時間同期
- `session:ending` - セッション終了警告

## 5. Server architecture diagram

```mermaid
graph TD
    A[Client Request] --> B[Hono Router]
    B --> C[Auth Middleware]
    C --> D[Rate Limiter]
    D --> E[Controller Layer]
    E --> F[Service Layer]
    F --> G[Repository Layer]
    G --> H[(Supabase DB)]
    
    F --> I[BytePlus RTC API]
    F --> J[Firebase Admin]
    F --> K[Push Notification]
    
    L[WebSocket Handler] --> M[Session Manager]
    M --> N[Room State Store]
    
    subgraph Server
        B
        C
        D
        E
        F
        G
        L
        M
        N
    end
```

## 6. Data model

### 6.1 Data model definition

```mermaid
erDiagram
    USERS ||--o{ TEAM_MEMBERS : belongs_to
    TEAMS ||--o{ TEAM_MEMBERS : has_many
    TEAMS ||--o{ BREAK_SESSIONS : has_many
    BREAK_SESSIONS ||--o{ VOICE_ROOMS : has_one
    VOICE_ROOMS ||--o{ PARTICIPANTS : has_many
    USERS ||--o{ PARTICIPANTS : participates_in

    USERS {
        uuid id PK
        string email
        string name
        jsonb voice_settings
        timestamp created_at
        timestamp updated_at
    }
    
    TEAMS {
        uuid id PK
        string name
        jsonb team_settings
        uuid owner_id FK
        timestamp created_at
        timestamp updated_at
    }
    
    TEAM_MEMBERS {
        uuid id PK
        uuid team_id FK
        uuid user_id FK
        string role
        timestamp joined_at
    }
    
    BREAK_SESSIONS {
        uuid id PK
        uuid team_id FK
        uuid created_by FK
        integer duration_seconds
        timestamp started_at
        timestamp ended_at
        string status
    }
    
    VOICE_ROOMS {
        uuid id PK
        uuid session_id FK
        string byteplus_room_id
        jsonb room_config
        timestamp created_at
        timestamp closed_at
    }
    
    PARTICIPANTS {
        uuid id PK
        uuid room_id FK
        uuid user_id FK
        timestamp joined_at
        timestamp left_at
        boolean is_muted
        jsonb audio_stats
    }
```

### 6.2 Data Definition Language

**Users Table (users)**
```sql
-- create table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    voice_settings JSONB DEFAULT '{"autoJoin": true, "noiseSuppress": true, "defaultMuted": false}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- create index
CREATE INDEX idx_users_email ON users(email);

-- RLS policies
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own data" ON users FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own data" ON users FOR UPDATE USING (auth.uid() = id);

-- Grant permissions
GRANT SELECT, UPDATE ON users TO authenticated;
GRANT SELECT ON users TO anon;
```

**Teams Table (teams)**
```sql
-- create table
CREATE TABLE teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    team_settings JSONB DEFAULT '{"maxParticipants": 8, "breakDuration": 300, "autoVoice": true}'::jsonb,
    owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- create index
CREATE INDEX idx_teams_owner_id ON teams(owner_id);

-- Grant permissions
GRANT ALL PRIVILEGES ON teams TO authenticated;
GRANT SELECT ON teams TO anon;
```

**Break Sessions Table (break_sessions)**
```sql
-- create table
CREATE TABLE break_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE CASCADE,
    duration_seconds INTEGER NOT NULL DEFAULT 300,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled'))
);

-- create index
CREATE INDEX idx_break_sessions_team_id ON break_sessions(team_id);
CREATE INDEX idx_break_sessions_started_at ON break_sessions(started_at DESC);

-- Grant permissions
GRANT ALL PRIVILEGES ON break_sessions TO authenticated;
GRANT SELECT ON break_sessions TO anon;
```

**Voice Rooms Table (voice_rooms)**
```sql
-- create table
CREATE TABLE voice_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES break_sessions(id) ON DELETE CASCADE,
    byteplus_room_id VARCHAR(100) UNIQUE NOT NULL,
    room_config JSONB DEFAULT '{"audioOnly": true, "maxParticipants": 8}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    closed_at TIMESTAMP WITH TIME ZONE
);

-- create index
CREATE INDEX idx_voice_rooms_session_id ON voice_rooms(session_id);
CREATE INDEX idx_voice_rooms_byteplus_room_id ON voice_rooms(byteplus_room_id);

-- Grant permissions
GRANT ALL PRIVILEGES ON voice_rooms TO authenticated;
GRANT SELECT ON voice_rooms TO anon;
```

**Participants Table (participants)**
```sql
-- create table
CREATE TABLE participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES voice_rooms(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    left_at TIMESTAMP WITH TIME ZONE,
    is_muted BOOLEAN DEFAULT false,
    audio_stats JSONB DEFAULT '{}'::jsonb
);

-- create index
CREATE INDEX idx_participants_room_id ON participants(room_id);
CREATE INDEX idx_participants_user_id ON participants(user_id);

-- Grant permissions
GRANT ALL PRIVILEGES ON participants TO authenticated;
GRANT SELECT ON participants TO anon;
```

**Initial Data**
```sql
-- Insert sample team settings
INSERT INTO teams (name, team_settings, owner_id) VALUES
('Development Team', '{"maxParticipants": 6, "breakDuration": 300, "autoVoice": true}', 
 (SELECT id FROM users LIMIT 1));

-- Insert default voice settings for existing users
UPDATE users SET voice_settings = '{"autoJoin": true, "noiseSuppress": true, "defaultMuted": false, "audioQuality": "standard"}'::jsonb 
WHERE voice_settings IS NULL;
```

## 7. Security & Privacy

### 7.1 Authentication & Authorization
- **Firebase Auth**: 既存認証システム連携
- **JWT Token**: API認証用短期トークン
- **RTC Token**: BytePlus RTC専用トークン（1時間有効）
- **Role-based Access**: チームメンバー/オーナー権限管理

### 7.2 Privacy Protection
- **No Recording**: 音声録音機能は実装しない
- **Consent UI**: 初回利用時の同意確認
- **Data Minimization**: 必要最小限のデータのみ収集
- **Encryption**: 通信時TLS1.3、保存時AES-256

### 7.3 Cost Optimization
- **Audio Only**: 映像機能は実装しない
- **Short Duration**: 5分間の短時間通話
- **Small Groups**: 最大8人の小規模グループ
- **Auto Disconnect**: 自動切断でコスト制御

## 8. Monitoring & Operations

### 8.1 Key Metrics
- **Join Success Rate**: 95%以上維持
- **Average Connection Time**: 10秒以内
- **Audio Quality Score**: ユーザー評価4.0以上
- **Cost per Session**: 目標$0.05以下

### 8.2 Error Handling
- **Network Failure**: 自動再接続（最大3回）
- **Token Expiry**: 自動更新機能
- **Device Switch**: 自動デバイス再選択
- **Permission Denied**: ユーザーガイダンス表示