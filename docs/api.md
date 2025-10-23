# PomoMate-ByteRTC API仕様書

## 概要

PomoMate-ByteRTCのREST API仕様書です。このAPIを使用して、ポモドーロタイマー、タスク管理、音声通話機能を利用できます。

## 目次

1. [認証](#認証)
2. [ユーザー管理](#ユーザー管理)
3. [ポモドーロセッション](#ポモドーロセッション)
4. [タスク管理](#タスク管理)
5. [音声ルーム](#音声ルーム)
6. [統計情報](#統計情報)
7. [システム](#システム)
8. [WebSocket API](#websocket-api)
9. [エラーハンドリング](#エラーハンドリング)

## 基本情報

- **ベースURL**: `https://api.pomomate.com/api/v1`
- **認証方式**: JWT Bearer Token
- **データ形式**: JSON
- **文字エンコーディング**: UTF-8

## 認証

### POST /auth/register

新規ユーザー登録

**リクエスト**
```json
{
  "email": "user@example.com",
  "password": "securePassword123",
  "username": "johndoe",
  "firstName": "John",
  "lastName": "Doe"
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "username": "johndoe",
      "firstName": "John",
      "lastName": "Doe",
      "createdAt": "2024-01-01T00:00:00.000Z"
    },
    "tokens": {
      "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "expiresIn": 3600
    }
  }
}
```

### POST /auth/login

ユーザーログイン

**リクエスト**
```json
{
  "email": "user@example.com",
  "password": "securePassword123"
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "username": "johndoe",
      "firstName": "John",
      "lastName": "Doe",
      "lastLoginAt": "2024-01-01T00:00:00.000Z"
    },
    "tokens": {
      "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "expiresIn": 3600
    }
  }
}
```

### POST /auth/refresh

トークンリフレッシュ

**リクエスト**
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": 3600
  }
}
```

### POST /auth/logout

ログアウト

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "message": "Successfully logged out"
}
```

## ユーザー管理

### GET /users/profile

現在のユーザープロフィール取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "username": "johndoe",
    "firstName": "John",
    "lastName": "Doe",
    "avatar": "https://example.com/avatar.jpg",
    "preferences": {
      "workDuration": 25,
      "shortBreakDuration": 5,
      "longBreakDuration": 15,
      "sessionsUntilLongBreak": 4,
      "autoStartBreaks": true,
      "autoStartPomodoros": false,
      "soundEnabled": true,
      "notificationsEnabled": true
    },
    "statistics": {
      "totalSessions": 150,
      "totalFocusTime": 3750,
      "streakDays": 7,
      "completedTasks": 45
    },
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
}
```

### PUT /users/profile

ユーザープロフィール更新

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "firstName": "John",
  "lastName": "Doe",
  "username": "johndoe_updated",
  "avatar": "https://example.com/new-avatar.jpg"
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "username": "johndoe_updated",
    "firstName": "John",
    "lastName": "Doe",
    "avatar": "https://example.com/new-avatar.jpg",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
}
```

### PUT /users/preferences

ユーザー設定更新

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "workDuration": 30,
  "shortBreakDuration": 5,
  "longBreakDuration": 20,
  "sessionsUntilLongBreak": 3,
  "autoStartBreaks": false,
  "autoStartPomodoros": true,
  "soundEnabled": true,
  "notificationsEnabled": false
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "workDuration": 30,
    "shortBreakDuration": 5,
    "longBreakDuration": 20,
    "sessionsUntilLongBreak": 3,
    "autoStartBreaks": false,
    "autoStartPomodoros": true,
    "soundEnabled": true,
    "notificationsEnabled": false,
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
}
```

## ポモドーロセッション

### POST /sessions

新しいポモドーロセッション開始

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "type": "work",
  "duration": 25,
  "taskId": "uuid",
  "roomId": "uuid"
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "type": "work",
    "duration": 25,
    "startTime": "2024-01-01T00:00:00.000Z",
    "endTime": "2024-01-01T00:25:00.000Z",
    "status": "active",
    "taskId": "uuid",
    "roomId": "uuid",
    "userId": "uuid"
  }
}
```

### GET /sessions

ポモドーロセッション一覧取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**クエリパラメータ**
- `page`: ページ番号（デフォルト: 1）
- `limit`: 1ページあたりの件数（デフォルト: 20）
- `status`: セッション状態でフィルタ（active, completed, paused, cancelled）
- `type`: セッションタイプでフィルタ（work, short_break, long_break）
- `startDate`: 開始日でフィルタ（YYYY-MM-DD）
- `endDate`: 終了日でフィルタ（YYYY-MM-DD）

**レスポンス**
```json
{
  "success": true,
  "data": {
    "sessions": [
      {
        "id": "uuid",
        "type": "work",
        "duration": 25,
        "startTime": "2024-01-01T00:00:00.000Z",
        "endTime": "2024-01-01T00:25:00.000Z",
        "status": "completed",
        "taskId": "uuid",
        "task": {
          "id": "uuid",
          "title": "Complete API documentation",
          "completed": true
        },
        "roomId": "uuid",
        "room": {
          "id": "uuid",
          "name": "Study Room 1"
        }
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 150,
      "totalPages": 8
    }
  }
}
```

### GET /sessions/:id

特定のポモドーロセッション取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "type": "work",
    "duration": 25,
    "startTime": "2024-01-01T00:00:00.000Z",
    "endTime": "2024-01-01T00:25:00.000Z",
    "status": "completed",
    "actualDuration": 24,
    "taskId": "uuid",
    "task": {
      "id": "uuid",
      "title": "Complete API documentation",
      "description": "Write comprehensive API documentation",
      "completed": true
    },
    "roomId": "uuid",
    "room": {
      "id": "uuid",
      "name": "Study Room 1",
      "participants": 3
    },
    "notes": "Productive session, completed the task early",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:25:00.000Z"
  }
}
```

### PUT /sessions/:id

ポモドーロセッション更新

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "status": "paused",
  "notes": "Taking a short break"
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "status": "paused",
    "notes": "Taking a short break",
    "updatedAt": "2024-01-01T00:15:00.000Z"
  }
}
```

### POST /sessions/:id/complete

ポモドーロセッション完了

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "actualDuration": 24,
  "notes": "Completed successfully",
  "taskCompleted": true
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "status": "completed",
    "actualDuration": 24,
    "notes": "Completed successfully",
    "completedAt": "2024-01-01T00:24:00.000Z"
  }
}
```

## タスク管理

### POST /tasks

新しいタスク作成

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "title": "Complete API documentation",
  "description": "Write comprehensive API documentation for the project",
  "priority": "high",
  "estimatedPomodoros": 4,
  "dueDate": "2024-01-07T23:59:59.000Z",
  "tags": ["documentation", "api", "urgent"]
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Complete API documentation",
    "description": "Write comprehensive API documentation for the project",
    "priority": "high",
    "estimatedPomodoros": 4,
    "completedPomodoros": 0,
    "completed": false,
    "dueDate": "2024-01-07T23:59:59.000Z",
    "tags": ["documentation", "api", "urgent"],
    "userId": "uuid",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
}
```

### GET /tasks

タスク一覧取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**クエリパラメータ**
- `page`: ページ番号（デフォルト: 1）
- `limit`: 1ページあたりの件数（デフォルト: 20）
- `completed`: 完了状態でフィルタ（true, false）
- `priority`: 優先度でフィルタ（low, medium, high）
- `tags`: タグでフィルタ（カンマ区切り）
- `search`: タイトル・説明での検索
- `sortBy`: ソート項目（createdAt, dueDate, priority）
- `sortOrder`: ソート順（asc, desc）

**レスポンス**
```json
{
  "success": true,
  "data": {
    "tasks": [
      {
        "id": "uuid",
        "title": "Complete API documentation",
        "description": "Write comprehensive API documentation for the project",
        "priority": "high",
        "estimatedPomodoros": 4,
        "completedPomodoros": 2,
        "completed": false,
        "dueDate": "2024-01-07T23:59:59.000Z",
        "tags": ["documentation", "api", "urgent"],
        "progress": 50,
        "createdAt": "2024-01-01T00:00:00.000Z",
        "updatedAt": "2024-01-03T00:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 25,
      "totalPages": 2
    },
    "summary": {
      "total": 25,
      "completed": 15,
      "pending": 10,
      "overdue": 2
    }
  }
}
```

### GET /tasks/:id

特定のタスク取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Complete API documentation",
    "description": "Write comprehensive API documentation for the project",
    "priority": "high",
    "estimatedPomodoros": 4,
    "completedPomodoros": 2,
    "completed": false,
    "dueDate": "2024-01-07T23:59:59.000Z",
    "tags": ["documentation", "api", "urgent"],
    "progress": 50,
    "sessions": [
      {
        "id": "uuid",
        "type": "work",
        "duration": 25,
        "startTime": "2024-01-01T09:00:00.000Z",
        "endTime": "2024-01-01T09:25:00.000Z",
        "status": "completed"
      }
    ],
    "timeSpent": 50,
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-03T00:00:00.000Z"
  }
}
```

### PUT /tasks/:id

タスク更新

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "title": "Complete API documentation (Updated)",
  "description": "Write comprehensive API documentation with examples",
  "priority": "medium",
  "estimatedPomodoros": 5,
  "dueDate": "2024-01-10T23:59:59.000Z",
  "tags": ["documentation", "api", "examples"]
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Complete API documentation (Updated)",
    "description": "Write comprehensive API documentation with examples",
    "priority": "medium",
    "estimatedPomodoros": 5,
    "dueDate": "2024-01-10T23:59:59.000Z",
    "tags": ["documentation", "api", "examples"],
    "updatedAt": "2024-01-03T00:00:00.000Z"
  }
}
```

### POST /tasks/:id/complete

タスク完了

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "completed": true,
    "completedAt": "2024-01-03T15:30:00.000Z",
    "updatedAt": "2024-01-03T15:30:00.000Z"
  }
}
```

### DELETE /tasks/:id

タスク削除

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "message": "Task deleted successfully"
}
```

## 音声ルーム

### POST /rooms

新しい音声ルーム作成

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "name": "Study Room 1",
  "description": "Focused study session for exam preparation",
  "maxParticipants": 6,
  "isPrivate": false,
  "password": "",
  "settings": {
    "allowChat": true,
    "allowScreenShare": false,
    "muteOnJoin": true,
    "recordSession": false
  }
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Study Room 1",
    "description": "Focused study session for exam preparation",
    "maxParticipants": 6,
    "currentParticipants": 1,
    "isPrivate": false,
    "isActive": true,
    "settings": {
      "allowChat": true,
      "allowScreenShare": false,
      "muteOnJoin": true,
      "recordSession": false
    },
    "ownerId": "uuid",
    "rtcToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
}
```

### GET /rooms

音声ルーム一覧取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**クエリパラメータ**
- `page`: ページ番号（デフォルト: 1）
- `limit`: 1ページあたりの件数（デフォルト: 20）
- `isActive`: アクティブ状態でフィルタ（true, false）
- `isPrivate`: プライベート状態でフィルタ（true, false）
- `search`: ルーム名での検索

**レスポンス**
```json
{
  "success": true,
  "data": {
    "rooms": [
      {
        "id": "uuid",
        "name": "Study Room 1",
        "description": "Focused study session for exam preparation",
        "maxParticipants": 6,
        "currentParticipants": 3,
        "isPrivate": false,
        "isActive": true,
        "owner": {
          "id": "uuid",
          "username": "johndoe",
          "avatar": "https://example.com/avatar.jpg"
        },
        "participants": [
          {
            "id": "uuid",
            "username": "johndoe",
            "avatar": "https://example.com/avatar.jpg",
            "joinedAt": "2024-01-01T00:00:00.000Z"
          }
        ],
        "createdAt": "2024-01-01T00:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 15,
      "totalPages": 1
    }
  }
}
```

### GET /rooms/:id

特定の音声ルーム取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Study Room 1",
    "description": "Focused study session for exam preparation",
    "maxParticipants": 6,
    "currentParticipants": 3,
    "isPrivate": false,
    "isActive": true,
    "settings": {
      "allowChat": true,
      "allowScreenShare": false,
      "muteOnJoin": true,
      "recordSession": false
    },
    "owner": {
      "id": "uuid",
      "username": "johndoe",
      "avatar": "https://example.com/avatar.jpg"
    },
    "participants": [
      {
        "id": "uuid",
        "username": "johndoe",
        "avatar": "https://example.com/avatar.jpg",
        "isMuted": false,
        "isOwner": true,
        "joinedAt": "2024-01-01T00:00:00.000Z"
      }
    ],
    "activeSessions": [
      {
        "userId": "uuid",
        "sessionId": "uuid",
        "type": "work",
        "remainingTime": 1200
      }
    ],
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
}
```

### POST /rooms/:id/join

音声ルーム参加

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "password": "room_password"
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "roomId": "uuid",
    "userId": "uuid",
    "rtcToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "rtcConfig": {
      "appId": "bytedance_app_id",
      "roomId": "uuid",
      "userId": "uuid",
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
    },
    "joinedAt": "2024-01-01T00:00:00.000Z"
  }
}
```

### POST /rooms/:id/leave

音声ルーム退出

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "message": "Successfully left the room"
}
```

### PUT /rooms/:id

音声ルーム設定更新（オーナーのみ）

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**リクエスト**
```json
{
  "name": "Updated Study Room",
  "description": "Updated description",
  "maxParticipants": 8,
  "settings": {
    "allowChat": false,
    "allowScreenShare": true,
    "muteOnJoin": false,
    "recordSession": true
  }
}
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Updated Study Room",
    "description": "Updated description",
    "maxParticipants": 8,
    "settings": {
      "allowChat": false,
      "allowScreenShare": true,
      "muteOnJoin": false,
      "recordSession": true
    },
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
}
```

## 統計情報

### GET /stats/overview

統計情報概要取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**クエリパラメータ**
- `period`: 期間（today, week, month, year, all）

**レスポンス**
```json
{
  "success": true,
  "data": {
    "period": "week",
    "sessions": {
      "total": 35,
      "completed": 32,
      "cancelled": 3,
      "totalFocusTime": 800,
      "averageSessionLength": 24.5
    },
    "tasks": {
      "total": 15,
      "completed": 12,
      "pending": 3,
      "completionRate": 80
    },
    "productivity": {
      "streakDays": 7,
      "bestDay": "2024-01-03",
      "bestDayFocusTime": 180,
      "averageDailyFocusTime": 114.3
    },
    "rooms": {
      "joined": 5,
      "created": 2,
      "totalTimeInRooms": 300
    }
  }
}
```

### GET /stats/sessions

セッション統計取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**クエリパラメータ**
- `period`: 期間（today, week, month, year）
- `groupBy`: グループ化（day, week, month）

**レスポンス**
```json
{
  "success": true,
  "data": {
    "period": "month",
    "groupBy": "day",
    "data": [
      {
        "date": "2024-01-01",
        "sessions": 5,
        "focusTime": 120,
        "completionRate": 100
      },
      {
        "date": "2024-01-02",
        "sessions": 4,
        "focusTime": 95,
        "completionRate": 75
      }
    ],
    "summary": {
      "totalSessions": 150,
      "totalFocusTime": 3750,
      "averageCompletionRate": 85.5,
      "bestDay": "2024-01-15",
      "bestDayFocusTime": 180
    }
  }
}
```

### GET /stats/tasks

タスク統計取得

**ヘッダー**
```
Authorization: Bearer <access_token>
```

**レスポンス**
```json
{
  "success": true,
  "data": {
    "overview": {
      "total": 100,
      "completed": 75,
      "pending": 20,
      "overdue": 5,
      "completionRate": 75
    },
    "byPriority": {
      "high": { "total": 20, "completed": 18 },
      "medium": { "total": 50, "completed": 40 },
      "low": { "total": 30, "completed": 17 }
    },
    "byTag": [
      { "tag": "work", "total": 40, "completed": 35 },
      { "tag": "personal", "total": 30, "completed": 20 },
      { "tag": "urgent", "total": 15, "completed": 12 }
    ],
    "productivity": {
      "averageCompletionTime": 3.5,
      "estimationAccuracy": 85,
      "mostProductiveHour": 14
    }
  }
}
```

## システム

### GET /health

ヘルスチェック

**レスポンス**
```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "timestamp": "2024-01-01T00:00:00.000Z",
    "uptime": 86400,
    "version": "1.0.0",
    "environment": "production"
  }
}
```

### GET /health/detailed

詳細ヘルスチェック

**レスポンス**
```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "timestamp": "2024-01-01T00:00:00.000Z",
    "uptime": 86400,
    "version": "1.0.0",
    "environment": "production",
    "checks": {
      "database": {
        "status": "healthy",
        "responseTime": 15,
        "connections": {
          "active": 5,
          "idle": 10,
          "total": 15
        }
      },
      "redis": {
        "status": "healthy",
        "responseTime": 2,
        "memory": {
          "used": "50MB",
          "max": "512MB",
          "usage": 9.8
        }
      },
      "bytertc": {
        "status": "healthy",
        "responseTime": 100
      }
    },
    "metrics": {
      "requests": {
        "total": 10000,
        "rps": 25.5,
        "averageResponseTime": 150
      },
      "memory": {
        "used": "256MB",
        "total": "1GB",
        "usage": 25.6
      },
      "cpu": {
        "usage": 15.2
      }
    }
  }
}
```

## WebSocket API

### 接続

```javascript
const socket = io('wss://api.pomomate.com', {
  auth: {
    token: 'your_jwt_token'
  }
});
```

### イベント

#### セッション関連

**session:start** - セッション開始通知
```json
{
  "sessionId": "uuid",
  "type": "work",
  "duration": 25,
  "startTime": "2024-01-01T00:00:00.000Z"
}
```

**session:update** - セッション更新通知
```json
{
  "sessionId": "uuid",
  "status": "paused",
  "remainingTime": 900
}
```

**session:complete** - セッション完了通知
```json
{
  "sessionId": "uuid",
  "status": "completed",
  "actualDuration": 24
}
```

#### ルーム関連

**room:join** - ルーム参加通知
```json
{
  "roomId": "uuid",
  "user": {
    "id": "uuid",
    "username": "johndoe",
    "avatar": "https://example.com/avatar.jpg"
  },
  "participantCount": 4
}
```

**room:leave** - ルーム退出通知
```json
{
  "roomId": "uuid",
  "userId": "uuid",
  "participantCount": 3
}
```

**room:message** - チャットメッセージ
```json
{
  "roomId": "uuid",
  "message": {
    "id": "uuid",
    "text": "Hello everyone!",
    "user": {
      "id": "uuid",
      "username": "johndoe"
    },
    "timestamp": "2024-01-01T00:00:00.000Z"
  }
}
```

#### 通知

**notification** - 一般通知
```json
{
  "type": "info",
  "title": "Session Complete",
  "message": "Your pomodoro session has been completed!",
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

### クライアント送信イベント

**join-room** - ルーム参加
```json
{
  "roomId": "uuid",
  "password": "optional_password"
}
```

**leave-room** - ルーム退出
```json
{
  "roomId": "uuid"
}
```

**send-message** - メッセージ送信
```json
{
  "roomId": "uuid",
  "text": "Hello everyone!"
}
```

**session-update** - セッション状態更新
```json
{
  "sessionId": "uuid",
  "status": "paused"
}
```

## エラーハンドリング

### エラーレスポンス形式

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      {
        "field": "email",
        "message": "Email is required"
      },
      {
        "field": "password",
        "message": "Password must be at least 8 characters"
      }
    ]
  },
  "timestamp": "2024-01-01T00:00:00.000Z",
  "path": "/api/v1/auth/register"
}
```

### エラーコード一覧

| コード | HTTPステータス | 説明 |
|--------|---------------|------|
| `VALIDATION_ERROR` | 400 | リクエストデータの検証エラー |
| `UNAUTHORIZED` | 401 | 認証が必要 |
| `FORBIDDEN` | 403 | アクセス権限なし |
| `NOT_FOUND` | 404 | リソースが見つからない |
| `CONFLICT` | 409 | リソースの競合 |
| `RATE_LIMIT_EXCEEDED` | 429 | レート制限超過 |
| `INTERNAL_SERVER_ERROR` | 500 | サーバー内部エラー |
| `SERVICE_UNAVAILABLE` | 503 | サービス利用不可 |

### 認証エラー

```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid or expired token"
  }
}
```

### バリデーションエラー

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      {
        "field": "email",
        "message": "Email format is invalid"
      }
    ]
  }
}
```

### レート制限エラー

```json
{
  "success": false,
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Too many requests",
    "retryAfter": 60
  }
}
```

## レート制限

- **認証エンドポイント**: 5回/分
- **一般API**: 100回/分
- **WebSocket接続**: 10回/分
- **ファイルアップロード**: 5回/分

## SDKとライブラリ

### JavaScript/TypeScript

```bash
npm install @pomomate/api-client
```

```typescript
import { PomoMateClient } from '@pomomate/api-client';

const client = new PomoMateClient({
  baseURL: 'https://api.pomomate.com/api/v1',
  apiKey: 'your_api_key'
});

// セッション開始
const session = await client.sessions.create({
  type: 'work',
  duration: 25,
  taskId: 'task-uuid'
});

// タスク一覧取得
const tasks = await client.tasks.list({
  completed: false,
  priority: 'high'
});
```

### Python

```bash
pip install pomomate-api
```

```python
from pomomate import PomoMateClient

client = PomoMateClient(
    base_url='https://api.pomomate.com/api/v1',
    api_key='your_api_key'
)

# セッション開始
session = client.sessions.create(
    type='work',
    duration=25,
    task_id='task-uuid'
)

# タスク一覧取得
tasks = client.tasks.list(
    completed=False,
    priority='high'
)
```

---

この API 仕様書は PomoMate-ByteRTC の完全な API リファレンスです。追加の質問や詳細な実装例が必要な場合は、開発チ