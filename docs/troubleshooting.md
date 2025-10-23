# PomoMate-ByteRTC トラブルシューティングガイド

## 概要

このドキュメントでは、PomoMate-ByteRTCアプリケーションで発生する可能性のある問題とその解決方法について説明します。

## 目次

1. [一般的な問題](#一般的な問題)
2. [アプリケーション起動問題](#アプリケーション起動問題)
3. [データベース関連問題](#データベース関連問題)
4. [Redis関連問題](#redis関連問題)
5. [WebSocket接続問題](#websocket接続問題)
6. [ByteRTC関連問題](#bytertc関連問題)
7. [パフォーマンス問題](#パフォーマンス問題)
8. [セキュリティ問題](#セキュリティ問題)
9. [ネットワーク問題](#ネットワーク問題)
10. [ログとデバッグ](#ログとデバッグ)

## 一般的な問題

### アプリケーションが応答しない

#### 症状
- HTTPリクエストがタイムアウトする
- ヘルスチェックが失敗する
- ユーザーがアプリケーションにアクセスできない

#### 診断手順

```bash
# プロセス状態の確認
pm2 status
ps aux | grep node

# ポート使用状況の確認
netstat -tlnp | grep :3000
lsof -i :3000

# システムリソースの確認
htop
free -h
df -h

# ログの確認
pm2 logs pomomate-bytertc
tail -f /opt/pomomate/logs/error-*.log
```

#### 解決方法

```bash
# アプリケーションの再起動
pm2 restart pomomate-bytertc

# 強制終了して再起動
pm2 kill
pm2 start ecosystem.config.js --env production

# システムリソースが不足している場合
# メモリクリア
echo 3 | sudo tee /proc/sys/vm/drop_caches

# ディスク容量の確保
sudo find /tmp -type f -atime +7 -delete
sudo journalctl --vacuum-time=7d
```

### 環境変数が読み込まれない

#### 症状
- アプリケーションがデフォルト設定で動作する
- データベース接続エラー
- 外部サービス連携エラー

#### 診断手順

```bash
# 環境変数の確認
printenv | grep -E "(NODE_ENV|DATABASE_URL|REDIS_URL)"

# .envファイルの確認
cat .env.production
ls -la .env*

# PM2環境変数の確認
pm2 show pomomate-bytertc
```

#### 解決方法

```bash
# .envファイルの権限確認
chmod 600 .env.production

# PM2設定の更新
pm2 delete pomomate-bytertc
pm2 start ecosystem.config.js --env production

# 環境変数の手動設定
export NODE_ENV=production
export DATABASE_URL="postgresql://user:pass@localhost:5432/db"
```

## アプリケーション起動問題

### Node.jsバージョン不適合

#### 症状
- `node: command not found`
- バージョン互換性エラー
- パッケージインストールエラー

#### 診断手順

```bash
# Node.jsバージョン確認
node --version
npm --version

# 必要バージョンの確認
cat package.json | grep -A 5 "engines"

# インストール済みNode.jsの確認
which node
ls -la /usr/bin/node*
```

#### 解決方法

```bash
# Node.jsの更新（Ubuntu/Debian）
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# nvmを使用したバージョン管理
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
source ~/.bashrc
nvm install 18
nvm use 18
nvm alias default 18
```

### 依存関係の問題

#### 症状
- `npm install`が失敗する
- モジュールが見つからないエラー
- バージョン競合エラー

#### 診断手順

```bash
# package.jsonの確認
cat package.json

# node_modulesの状態確認
ls -la node_modules/
npm ls

# キャッシュの確認
npm cache verify
```

#### 解決方法

```bash
# クリーンインストール
rm -rf node_modules package-lock.json
npm cache clean --force
npm install

# 特定パッケージの問題
npm install <package-name> --force
npm audit fix

# Yarnを使用する場合
rm -rf node_modules yarn.lock
yarn install
```

### TypeScriptコンパイルエラー

#### 症状
- ビルドが失敗する
- 型エラー
- 設定ファイルエラー

#### 診断手順

```bash
# TypeScriptバージョン確認
npx tsc --version

# 設定ファイル確認
cat tsconfig.json

# コンパイルエラーの詳細確認
npx tsc --noEmit
npm run build
```

#### 解決方法

```bash
# TypeScriptの更新
npm install -D typescript@latest

# 型定義の更新
npm install -D @types/node@latest @types/express@latest

# 設定の修正
npx tsc --init

# 段階的な修正
npx tsc --noEmit --skipLibCheck
```

## データベース関連問題

### PostgreSQL接続エラー

#### 症状
- `ECONNREFUSED`エラー
- 認証エラー
- タイムアウトエラー

#### 診断手順

```bash
# PostgreSQL状態確認
sudo systemctl status postgresql
sudo -u postgres psql -c "SELECT version();"

# 接続テスト
psql -h localhost -U pomomate_user -d pomomate_production

# 設定ファイル確認
sudo cat /etc/postgresql/*/main/postgresql.conf | grep listen_addresses
sudo cat /etc/postgresql/*/main/pg_hba.conf
```

#### 解決方法

```bash
# PostgreSQLサービス再起動
sudo systemctl restart postgresql

# 接続設定の修正
sudo nano /etc/postgresql/*/main/postgresql.conf
# listen_addresses = 'localhost'

sudo nano /etc/postgresql/*/main/pg_hba.conf
# host pomomate_production pomomate_user 127.0.0.1/32 md5

# 設定反映
sudo systemctl reload postgresql

# ユーザー権限の確認
sudo -u postgres psql
\du
GRANT ALL PRIVILEGES ON DATABASE pomomate_production TO pomomate_user;
```

### データベースマイグレーションエラー

#### 症状
- マイグレーション実行失敗
- スキーマ不整合
- データ損失

#### 診断手順

```bash
# マイグレーション状態確認
npm run migrate:status

# データベーススキーマ確認
psql -h localhost -U pomomate_user -d pomomate_production -c "\dt"

# マイグレーションファイル確認
ls -la migrations/
```

#### 解決方法

```bash
# マイグレーションのロールバック
npm run migrate:down

# 特定のマイグレーションまでロールバック
npm run migrate:down:to 20231201000000

# 強制的なマイグレーション実行
npm run migrate:up --force

# データベースの再作成（開発環境のみ）
npm run db:drop
npm run db:create
npm run migrate:up
npm run seed:run
```

### データベースパフォーマンス問題

#### 症状
- クエリが遅い
- 接続プールが枯渇
- デッドロック発生

#### 診断手順

```sql
-- アクティブな接続確認
SELECT pid, usename, application_name, client_addr, state, query_start, query
FROM pg_stat_activity
WHERE state = 'active';

-- スロークエリ確認
SELECT query, mean_time, calls, total_time
FROM pg_stat_statements
WHERE mean_time > 1000
ORDER BY mean_time DESC
LIMIT 10;

-- ロック状況確認
SELECT blocked_locks.pid AS blocked_pid,
       blocked_activity.usename AS blocked_user,
       blocking_locks.pid AS blocking_pid,
       blocking_activity.usename AS blocking_user,
       blocked_activity.query AS blocked_statement,
       blocking_activity.query AS current_statement_in_blocking_process
FROM pg_catalog.pg_locks blocked_locks
JOIN pg_catalog.pg_stat_activity blocked_activity ON blocked_activity.pid = blocked_locks.pid
JOIN pg_catalog.pg_locks blocking_locks ON blocking_locks.locktype = blocked_locks.locktype
JOIN pg_catalog.pg_stat_activity blocking_activity ON blocking_activity.pid = blocking_locks.pid
WHERE NOT blocked_locks.granted;
```

#### 解決方法

```sql
-- インデックスの追加
CREATE INDEX CONCURRENTLY idx_users_email ON users(email);
CREATE INDEX CONCURRENTLY idx_sessions_user_id ON pomodoro_sessions(user_id);

-- 統計情報の更新
ANALYZE;

-- 接続プール設定の調整
-- backend/config/database.ts
pool: {
  min: 2,
  max: 20,
  acquire: 30000,
  idle: 10000
}

-- デッドロックの解決
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid = <blocking_pid>;
```

## Redis関連問題

### Redis接続エラー

#### 症状
- `ECONNREFUSED`エラー
- 認証エラー
- タイムアウトエラー

#### 診断手順

```bash
# Redis状態確認
sudo systemctl status redis-server
redis-cli ping

# 設定確認
sudo cat /etc/redis/redis.conf | grep -E "(bind|port|requirepass)"

# 接続テスト
redis-cli -h localhost -p 6379 -a your_password ping
```

#### 解決方法

```bash
# Redisサービス再起動
sudo systemctl restart redis-server

# 設定修正
sudo nano /etc/redis/redis.conf
# bind 127.0.0.1
# port 6379
# requirepass your_password

# 設定反映
sudo systemctl reload redis-server

# 接続確認
redis-cli -a your_password info server
```

### Redisメモリ不足

#### 症状
- `OOM`エラー
- キーの自動削除
- パフォーマンス低下

#### 診断手順

```bash
# メモリ使用量確認
redis-cli info memory

# キー数確認
redis-cli dbsize

# 大きなキー確認
redis-cli --bigkeys

# メモリ使用量の詳細
redis-cli memory usage <key>
```

#### 解決方法

```bash
# メモリ制限の調整
redis-cli config set maxmemory 1gb
redis-cli config set maxmemory-policy allkeys-lru

# 設定ファイルに永続化
sudo nano /etc/redis/redis.conf
# maxmemory 1gb
# maxmemory-policy allkeys-lru

# 不要なキーの削除
redis-cli flushdb

# TTLの設定
redis-cli expire <key> 3600
```

### Redisデータ破損

#### 症状
- データが読み込めない
- 起動時エラー
- 不整合なデータ

#### 診断手順

```bash
# Redisログ確認
sudo tail -f /var/log/redis/redis-server.log

# データファイル確認
sudo ls -la /var/lib/redis/

# 整合性チェック
redis-check-rdb /var/lib/redis/dump.rdb
```

#### 解決方法

```bash
# バックアップからの復元
sudo systemctl stop redis-server
sudo cp /opt/backups/redis/redis_backup.rdb /var/lib/redis/dump.rdb
sudo chown redis:redis /var/lib/redis/dump.rdb
sudo systemctl start redis-server

# データファイルの修復
redis-check-rdb --fix /var/lib/redis/dump.rdb

# 最悪の場合、データリセット
sudo systemctl stop redis-server
sudo rm /var/lib/redis/dump.rdb
sudo systemctl start redis-server
```

## WebSocket接続問題

### WebSocket接続失敗

#### 症状
- クライアントが接続できない
- 接続が頻繁に切断される
- リアルタイム機能が動作しない

#### 診断手順

```bash
# WebSocket接続確認
curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: test" http://localhost:3000/socket.io/

# アクティブ接続数確認
netstat -an | grep :3000 | grep ESTABLISHED | wc -l

# ログ確認
grep -i websocket /opt/pomomate/logs/combined-*.log
```

#### 解決方法

```typescript
// backend/server.ts - WebSocket設定の調整
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    methods: ["GET", "POST"]
  },
  transports: ['websocket', 'polling'],
  pingTimeout: 60000,
  pingInterval: 25000,
  upgradeTimeout: 30000,
  maxHttpBufferSize: 1e6
});

// 接続エラーハンドリング
io.on('connection', (socket) => {
  socket.on('error', (error) => {
    logger.error('WebSocket error:', error);
  });
  
  socket.on('disconnect', (reason) => {
    logger.info('WebSocket disconnected:', reason);
  });
});
```

```bash
# Nginx設定の確認（プロキシ使用時）
sudo nano /etc/nginx/sites-available/pomomate

# WebSocket用設定
location /socket.io/ {
    proxy_pass http://pomomate_backend;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 86400;
}
```

### WebSocketメモリリーク

#### 症状
- メモリ使用量が増加し続ける
- 接続数が異常に多い
- アプリケーションが不安定

#### 診断手順

```bash
# メモリ使用量監視
ps aux | grep node
cat /proc/<pid>/status | grep VmRSS

# WebSocket接続数確認
lsof -i :3000 | wc -l

# ヒープダンプ取得
kill -USR2 <node_process_pid>
```

#### 解決方法

```typescript
// 接続制限の実装
const MAX_CONNECTIONS = 1000;
let connectionCount = 0;

io.on('connection', (socket) => {
  connectionCount++;
  
  if (connectionCount > MAX_CONNECTIONS) {
    socket.disconnect(true);
    return;
  }
  
  socket.on('disconnect', () => {
    connectionCount--;
  });
});

// タイムアウト設定
socket.setTimeout(300000); // 5分

// 定期的なクリーンアップ
setInterval(() => {
  io.sockets.sockets.forEach((socket) => {
    if (socket.disconnected) {
      socket.removeAllListeners();
    }
  });
}, 60000);
```

## ByteRTC関連問題

### ByteRTC初期化エラー

#### 症状
- 音声通話が開始できない
- SDK初期化失敗
- 認証エラー

#### 診断手順

```bash
# 環境変数確認
echo $BYTEDANCE_APP_ID
echo $BYTEDANCE_APP_KEY

# ログ確認
grep -i bytertc /opt/pomomate/logs/combined-*.log

# ネットワーク接続確認
curl -I https://rtc-sg.bytedance.com
```

#### 解決方法

```typescript
// backend/services/rtc.ts - エラーハンドリング強化
export class RTCService {
  private async initializeSDK() {
    try {
      const config = {
        appId: process.env.BYTEDANCE_APP_ID,
        appKey: process.env.BYTEDANCE_APP_KEY,
        secretKey: process.env.BYTEDANCE_SECRET_KEY
      };
      
      if (!config.appId || !config.appKey || !config.secretKey) {
        throw new Error('ByteRTC configuration missing');
      }
      
      // SDK初期化
      await this.sdk.initialize(config);
      
    } catch (error) {
      logger.error('ByteRTC initialization failed:', error);
      throw error;
    }
  }
  
  async createRoom(roomId: string, userId: string) {
    try {
      const token = await this.generateToken(roomId, userId);
      return await this.sdk.createRoom({
        roomId,
        userId,
        token,
        timeout: 30000
      });
    } catch (error) {
      logger.error('Room creation failed:', error);
      throw error;
    }
  }
}
```

### 音声品質問題

#### 症状
- 音声が途切れる
- エコーやノイズ
- 遅延が大きい

#### 診断手順

```bash
# ネットワーク品質確認
ping -c 10 rtc-sg.bytedance.com
traceroute rtc-sg.bytedance.com

# 帯域幅テスト
speedtest-cli

# システムリソース確認
htop
```

#### 解決方法

```typescript
// 音声設定の最適化
const audioConfig = {
  codec: 'opus',
  bitrate: 64000,
  sampleRate: 48000,
  channels: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true
};

// 適応的品質制御
const adaptiveQuality = {
  enableAdaptiveBitrate: true,
  minBitrate: 32000,
  maxBitrate: 128000,
  targetLatency: 150
};
```

## パフォーマンス問題

### 高いCPU使用率

#### 症状
- CPU使用率が常に高い
- レスポンスが遅い
- システムが不安定

#### 診断手順

```bash
# CPU使用率確認
htop
top -p $(pgrep node)

# プロファイリング
node --prof dist/server.js
node --prof-process isolate-*.log > profile.txt

# システムコール確認
strace -p <node_process_pid>
```

#### 解決方法

```bash
# PM2クラスターモード
pm2 start ecosystem.config.js --env production -i max

# Node.jsオプション調整
node --max-old-space-size=2048 --optimize-for-size dist/server.js

# 不要な処理の最適化
# - 同期処理を非同期に変更
# - キャッシュの活用
# - データベースクエリの最適化
```

### メモリリーク

#### 症状
- メモリ使用量が増加し続ける
- Out of Memory エラー
- アプリケーションクラッシュ

#### 診断手順

```bash
# メモリ使用量監視
ps aux | grep node
cat /proc/<pid>/smaps | grep -i heap

# ヒープダンプ分析
node --inspect dist/server.js
# Chrome DevToolsでメモリプロファイリング

# メモリリーク検出
npm install -g clinic
clinic doctor -- node dist/server.js
```

#### 解決方法

```typescript
// イベントリスナーのクリーンアップ
class EventManager {
  private listeners: Map<string, Function[]> = new Map();
  
  addListener(event: string, callback: Function) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(callback);
  }
  
  removeAllListeners() {
    this.listeners.clear();
  }
}

// タイマーのクリーンアップ
const timers: NodeJS.Timeout[] = [];

function addTimer(callback: Function, delay: number) {
  const timer = setTimeout(callback, delay);
  timers.push(timer);
  return timer;
}

function clearAllTimers() {
  timers.forEach(timer => clearTimeout(timer));
  timers.length = 0;
}

// プロセス終了時のクリーンアップ
process.on('SIGTERM', () => {
  clearAllTimers();
  // その他のクリーンアップ処理
});
```

### データベースパフォーマンス

#### 症状
- クエリが遅い
- 接続タイムアウト
- デッドロック頻発

#### 診断手順

```sql
-- 実行中のクエリ確認
SELECT pid, now() - pg_stat_activity.query_start AS duration, query 
FROM pg_stat_activity 
WHERE (now() - pg_stat_activity.query_start) > interval '5 minutes';

-- インデックス使用状況
SELECT schemaname, tablename, indexname, idx_scan, idx_tup_read, idx_tup_fetch
FROM pg_stat_user_indexes
ORDER BY idx_scan DESC;

-- テーブルサイズ確認
SELECT schemaname, tablename, pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) as size
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;
```

#### 解決方法

```sql
-- インデックス追加
CREATE INDEX CONCURRENTLY idx_sessions_created_at ON pomodoro_sessions(created_at);
CREATE INDEX CONCURRENTLY idx_users_last_login ON users(last_login_at);

-- パーティショニング（大きなテーブル）
CREATE TABLE pomodoro_sessions_2024 PARTITION OF pomodoro_sessions
FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');

-- 統計情報更新
ANALYZE;

-- 接続プール調整
-- backend/config/database.ts
pool: {
  min: 5,
  max: 30,
  acquire: 60000,
  idle: 10000
}
```

## セキュリティ問題

### 不正アクセス検知

#### 症状
- 異常なトラフィック
- 認証失敗の増加
- 不審なユーザーエージェント

#### 診断手順

```bash
# アクセスログ分析
grep "401\|403" /var/log/nginx/access.log | tail -100

# 異常なIPアドレス検出
awk '{print $1}' /var/log/nginx/access.log | sort | uniq -c | sort -nr | head -20

# セキュリティスキャン実行
./scripts/security-check.sh -v
```

#### 解決方法

```bash
# IP制限（Nginx）
sudo nano /etc/nginx/sites-available/pomomate

# 特定IPのブロック
location / {
    deny 192.168.1.100;
    deny 10.0.0.0/8;
    allow all;
}

# レート制限強化
limit_req_zone $binary_remote_addr zone=api:10m rate=10r/m;
limit_req zone=api burst=20 nodelay;

# Fail2ban設定
sudo apt-get install fail2ban
sudo nano /etc/fail2ban/jail.local

[nginx-limit-req]
enabled = true
filter = nginx-limit-req
action = iptables-multiport[name=ReqLimit, port="http,https", protocol=tcp]
logpath = /var/log/nginx/error.log
findtime = 600
bantime = 7200
maxretry = 10
```

### SSL/TLS問題

#### 症状
- 証明書エラー
- 暗号化接続失敗
- ブラウザ警告

#### 診断手順

```bash
# 証明書確認
openssl x509 -in /etc/ssl/certs/pomomate.crt -text -noout

# SSL設定テスト
openssl s_client -connect your-domain.com:443

# 証明書有効期限確認
openssl x509 -in /etc/ssl/certs/pomomate.crt -noout -dates
```

#### 解決方法

```bash
# Let's Encrypt証明書更新
sudo certbot renew --dry-run
sudo certbot renew

# 証明書の再生成
sudo certbot delete --cert-name your-domain.com
sudo certbot --nginx -d your-domain.com

# SSL設定強化
sudo nano /etc/nginx/sites-available/pomomate

ssl_protocols TLSv1.2 TLSv1.3;
ssl_ciphers ECDHE-RSA-AES256-GCM-SHA512:DHE-RSA-AES256-GCM-SHA512;
ssl_prefer_server_ciphers off;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

## ネットワーク問題

### 接続タイムアウト

#### 症状
- API呼び出しがタイムアウト
- 外部サービス接続失敗
- ネットワーク遅延

#### 診断手順

```bash
# ネットワーク接続確認
ping google.com
traceroute google.com

# DNS解決確認
nslookup your-domain.com
dig your-domain.com

# ポート接続確認
telnet your-domain.com 443
nc -zv your-domain.com 443
```

#### 解決方法

```bash
# DNS設定確認
sudo nano /etc/resolv.conf
# nameserver 8.8.8.8
# nameserver 8.8.4.4

# ファイアウォール設定
sudo ufw status
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# ネットワーク設定最適化
sudo nano /etc/sysctl.conf
# net.core.rmem_max = 16777216
# net.core.wmem_max = 16777216
# net.ipv4.tcp_rmem = 4096 87380 16777216
# net.ipv4.tcp_wmem = 4096 65536 16777216

sudo sysctl -p
```

### プロキシ設定問題

#### 症状
- リバースプロキシエラー
- 静的ファイル配信失敗
- WebSocket接続問題

#### 診断手順

```bash
# Nginx設定テスト
sudo nginx -t

# Nginx状態確認
sudo systemctl status nginx

# アクセスログ確認
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

#### 解決方法

```bash
# Nginx設定修正
sudo nano /etc/nginx/sites-available/pomomate

# プロキシ設定最適化
location /api/ {
    proxy_pass http://pomomate_backend;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_cache_bypass $http_upgrade;
    proxy_read_timeout 86400;
    proxy_connect_timeout 60s;
    proxy_send_timeout 60s;
}

# 設定反映
sudo nginx -s reload
```

## ログとデバッグ

### ログレベル調整

```typescript
// backend/utils/logger.ts
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  levels: {
    error: 0,
    warn: 1,
    info: 2,
    http: 3,
    debug: 4
  }
});

// デバッグモード有効化
if (process.env.NODE_ENV === 'development') {
  logger.add(new winston.transports.Console({
    level: 'debug',
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple()
    )
  }));
}
```

### デバッグツール

```bash
# Node.js デバッガー
node --inspect=0.0.0.0:9229 dist/server.js

# PM2 モニタリング
pm2 monit

# リアルタイムログ監視
tail -f /opt/pomomate/logs/combined-*.log | grep ERROR

# ログ分析
grep -E "(ERROR|WARN)" /opt/pomomate/logs/combined-*.log | tail -50
awk '/ERROR/ {print $1, $2, $NF}' /opt/pomomate/logs/combined-*.log
```

### パフォーマンス分析

```bash
# CPU プロファイリング
node --prof dist/server.js
node --prof-process isolate-*.log > cpu-profile.txt

# メモリプロファイリング
node --inspect dist/server.js
# Chrome DevTools Memory タブ

# ネットワーク分析
tcpdump -i any -w network.pcap port 3000
wireshark network.pcap
```

### トラブルシューティングチェックリスト

#### 問題発生時の初期対応

1. **システム状態確認**
   - [ ] アプリケーションプロセス状態
   - [ ] システムリソース使用量
   - [ ] ディスク容量
   - [ ] ネットワーク接続

2. **ログ確認**
   - [ ] アプリケーションログ
   - [ ] システムログ
   - [ ] Webサーバーログ
   - [ ] データベースログ

3. **設定確認**
   - [ ] 環境変数
   - [ ] 設定ファイル
   - [ ] 権限設定
   - [ ] ネットワーク設定

4. **外部依存関係確認**
   - [ ] データベース接続
   - [ ] Redis接続
   - [ ] 外部API接続
   - [ ] DNS解決

5. **復旧手順**
   - [ ] サービス再起動
   - [ ] 設定修正
   - [ ] バックアップからの復元
   - [ ] 緊急時対応

---

このトラブルシューティングガイドを参考に、PomoMate-ByteRTCアプリケーションで発生する問題を迅速に解決してください。問題が解決しない場合は、詳細なログとエラーメッセージを収集して、開発チームに報告してください。