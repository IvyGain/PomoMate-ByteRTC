# PomoMate-ByteRTC デプロイガイド

## 概要

このドキュメントでは、PomoMate-ByteRTCアプリケーションの本番環境へのデプロイ手順について説明します。

## 目次

1. [前提条件](#前提条件)
2. [環境設定](#環境設定)
3. [デプロイ方法](#デプロイ方法)
4. [設定ファイル](#設定ファイル)
5. [データベース設定](#データベース設定)
6. [SSL/TLS設定](#ssltls設定)
7. [監視設定](#監視設定)
8. [バックアップ設定](#バックアップ設定)
9. [トラブルシューティング](#トラブルシューティング)

## 前提条件

### システム要件

- **OS**: Ubuntu 20.04 LTS以上 / CentOS 8以上
- **CPU**: 2コア以上
- **メモリ**: 4GB以上
- **ストレージ**: 20GB以上の空き容量
- **ネットワーク**: インターネット接続

### 必要なソフトウェア

- Node.js 18.x以上
- npm 8.x以上
- PostgreSQL 13以上
- Redis 6.x以上
- Nginx 1.18以上
- Docker 20.x以上（Dockerデプロイの場合）
- Docker Compose 2.x以上（Dockerデプロイの場合）

## 環境設定

### 1. システムパッケージの更新

```bash
# Ubuntu/Debian
sudo apt update && sudo apt upgrade -y

# CentOS/RHEL
sudo yum update -y
```

### 2. Node.jsのインストール

```bash
# NodeSourceリポジトリを追加
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -

# Node.jsをインストール
sudo apt-get install -y nodejs

# バージョン確認
node --version
npm --version
```

### 3. PostgreSQLのインストール

```bash
# PostgreSQLをインストール
sudo apt-get install -y postgresql postgresql-contrib

# PostgreSQLサービスを開始
sudo systemctl start postgresql
sudo systemctl enable postgresql

# データベースユーザーを作成
sudo -u postgres createuser --interactive
sudo -u postgres createdb pomomate_production
```

### 4. Redisのインストール

```bash
# Redisをインストール
sudo apt-get install -y redis-server

# Redisサービスを開始
sudo systemctl start redis-server
sudo systemctl enable redis-server

# Redis設定を編集
sudo nano /etc/redis/redis.conf
```

### 5. Nginxのインストール

```bash
# Nginxをインストール
sudo apt-get install -y nginx

# Nginxサービスを開始
sudo systemctl start nginx
sudo systemctl enable nginx
```

## デプロイ方法

### 方法1: 直接デプロイ

#### 1. アプリケーションのクローン

```bash
# プロジェクトディレクトリを作成
sudo mkdir -p /opt/pomomate
sudo chown $USER:$USER /opt/pomomate

# リポジトリをクローン
cd /opt/pomomate
git clone https://github.com/your-org/PomoMate-ByteRTC.git .
```

#### 2. 依存関係のインストール

```bash
# バックエンドの依存関係をインストール
cd /opt/pomomate
npm install --production

# フロントエンドの依存関係をインストール
cd frontend
npm install --production
npm run build
```

#### 3. 環境変数の設定

```bash
# 本番環境用の.envファイルを作成
cp .env.example .env.production

# 環境変数を編集
nano .env.production
```

#### 4. データベースマイグレーション

```bash
# データベースマイグレーションを実行
npm run migrate:production
```

#### 5. アプリケーションの起動

```bash
# PM2をグローバルにインストール
sudo npm install -g pm2

# アプリケーションを起動
pm2 start ecosystem.config.js --env production

# PM2の自動起動を設定
pm2 startup
pm2 save
```

### 方法2: Dockerデプロイ

#### 1. Dockerイメージのビルド

```bash
# プロジェクトディレクトリに移動
cd /opt/pomomate

# Dockerイメージをビルド
docker build -t pomomate-bytertc:latest .
```

#### 2. Docker Composeでの起動

```bash
# 本番環境用のDocker Composeファイルを使用
docker-compose -f docker-compose.prod.yml up -d
```

#### 3. コンテナの確認

```bash
# コンテナの状態を確認
docker-compose -f docker-compose.prod.yml ps

# ログを確認
docker-compose -f docker-compose.prod.yml logs -f
```

## 設定ファイル

### 環境変数設定 (.env.production)

```env
# アプリケーション設定
NODE_ENV=production
PORT=3000
HOST=0.0.0.0

# データベース設定
DATABASE_URL=postgresql://username:password@localhost:5432/pomomate_production
DB_HOST=localhost
DB_PORT=5432
DB_NAME=pomomate_production
DB_USER=pomomate_user
DB_PASSWORD=your_secure_password

# Redis設定
REDIS_URL=redis://localhost:6379
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=your_redis_password

# JWT設定
JWT_SECRET=your_very_secure_jwt_secret_key_here
JWT_EXPIRES_IN=7d
JWT_REFRESH_EXPIRES_IN=30d

# ByteRTC設定
BYTEDANCE_APP_ID=your_bytedance_app_id
BYTEDANCE_APP_KEY=your_bytedance_app_key
BYTEDANCE_SECRET_KEY=your_bytedance_secret_key

# セキュリティ設定
CORS_ORIGIN=https://your-domain.com
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# ログ設定
LOG_LEVEL=info
LOG_FILE_PATH=/var/log/pomomate
LOG_MAX_SIZE=10m
LOG_MAX_FILES=5

# メトリクス設定
METRICS_ENABLED=true
METRICS_PORT=9090

# SSL設定
SSL_ENABLED=true
SSL_CERT_PATH=/etc/ssl/certs/pomomate.crt
SSL_KEY_PATH=/etc/ssl/private/pomomate.key

# メール設定（通知用）
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASSWORD=your-app-password
SMTP_FROM=noreply@your-domain.com
```

### PM2設定 (ecosystem.config.js)

```javascript
module.exports = {
  apps: [{
    name: 'pomomate-bytertc',
    script: './dist/server.js',
    instances: 'max',
    exec_mode: 'cluster',
    env: {
      NODE_ENV: 'development'
    },
    env_production: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    error_file: '/var/log/pomomate/err.log',
    out_file: '/var/log/pomomate/out.log',
    log_file: '/var/log/pomomate/combined.log',
    time: true,
    max_memory_restart: '1G',
    node_args: '--max-old-space-size=1024',
    watch: false,
    ignore_watch: ['node_modules', 'logs'],
    restart_delay: 4000,
    max_restarts: 10,
    min_uptime: '10s'
  }]
};
```

### Nginx設定 (/etc/nginx/sites-available/pomomate)

```nginx
upstream pomomate_backend {
    server 127.0.0.1:3000;
    keepalive 32;
}

server {
    listen 80;
    server_name your-domain.com www.your-domain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name your-domain.com www.your-domain.com;

    # SSL設定
    ssl_certificate /etc/ssl/certs/pomomate.crt;
    ssl_certificate_key /etc/ssl/private/pomomate.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-RSA-AES256-GCM-SHA512:DHE-RSA-AES256-GCM-SHA512:ECDHE-RSA-AES256-GCM-SHA384:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;

    # セキュリティヘッダー
    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;
    add_header X-XSS-Protection "1; mode=block";
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin";

    # 静的ファイルの配信
    location /static/ {
        alias /opt/pomomate/frontend/build/static/;
        expires 1y;
        add_header Cache-Control "public, immutable";
        gzip_static on;
    }

    # APIエンドポイント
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
    }

    # WebSocketエンドポイント
    location /socket.io/ {
        proxy_pass http://pomomate_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # メトリクスエンドポイント（内部アクセスのみ）
    location /metrics {
        allow 127.0.0.1;
        allow 10.0.0.0/8;
        deny all;
        proxy_pass http://pomomate_backend;
    }

    # フロントエンドアプリケーション
    location / {
        try_files $uri $uri/ /index.html;
        root /opt/pomomate/frontend/build;
        index index.html;
        
        # キャッシュ設定
        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
            expires 1y;
            add_header Cache-Control "public, immutable";
        }
    }

    # ログ設定
    access_log /var/log/nginx/pomomate_access.log;
    error_log /var/log/nginx/pomomate_error.log;
}
```

## データベース設定

### PostgreSQL設定

#### 1. データベースユーザーの作成

```sql
-- PostgreSQLに接続
sudo -u postgres psql

-- ユーザーを作成
CREATE USER pomomate_user WITH PASSWORD 'your_secure_password';

-- データベースを作成
CREATE DATABASE pomomate_production OWNER pomomate_user;

-- 権限を付与
GRANT ALL PRIVILEGES ON DATABASE pomomate_production TO pomomate_user;

-- 接続を終了
\q
```

#### 2. PostgreSQL設定の調整

```bash
# postgresql.confを編集
sudo nano /etc/postgresql/13/main/postgresql.conf
```

```conf
# 接続設定
listen_addresses = 'localhost'
port = 5432
max_connections = 100

# メモリ設定
shared_buffers = 256MB
effective_cache_size = 1GB
work_mem = 4MB
maintenance_work_mem = 64MB

# ログ設定
log_destination = 'stderr'
logging_collector = on
log_directory = 'log'
log_filename = 'postgresql-%Y-%m-%d_%H%M%S.log'
log_rotation_age = 1d
log_rotation_size = 10MB
log_min_duration_statement = 1000

# パフォーマンス設定
checkpoint_completion_target = 0.9
wal_buffers = 16MB
default_statistics_target = 100
```

#### 3. pg_hba.conf設定

```bash
# pg_hba.confを編集
sudo nano /etc/postgresql/13/main/pg_hba.conf
```

```conf
# TYPE  DATABASE        USER            ADDRESS                 METHOD
local   all             postgres                                peer
local   all             all                                     peer
host    pomomate_production pomomate_user 127.0.0.1/32         md5
host    pomomate_production pomomate_user ::1/128               md5
```

### Redis設定

```bash
# redis.confを編集
sudo nano /etc/redis/redis.conf
```

```conf
# ネットワーク設定
bind 127.0.0.1
port 6379
protected-mode yes

# セキュリティ設定
requirepass your_redis_password

# メモリ設定
maxmemory 512mb
maxmemory-policy allkeys-lru

# 永続化設定
save 900 1
save 300 10
save 60 10000

# ログ設定
loglevel notice
logfile /var/log/redis/redis-server.log

# パフォーマンス設定
tcp-keepalive 300
timeout 0
```

## SSL/TLS設定

### Let's Encryptを使用したSSL証明書の取得

```bash
# Certbotをインストール
sudo apt-get install -y certbot python3-certbot-nginx

# SSL証明書を取得
sudo certbot --nginx -d your-domain.com -d www.your-domain.com

# 自動更新を設定
sudo crontab -e
```

```cron
# SSL証明書の自動更新（毎日午前2時）
0 2 * * * /usr/bin/certbot renew --quiet
```

### 自己署名証明書の作成（開発/テスト用）

```bash
# 証明書ディレクトリを作成
sudo mkdir -p /etc/ssl/private
sudo mkdir -p /etc/ssl/certs

# 秘密鍵を生成
sudo openssl genrsa -out /etc/ssl/private/pomomate.key 2048

# 証明書署名要求を作成
sudo openssl req -new -key /etc/ssl/private/pomomate.key -out /tmp/pomomate.csr

# 自己署名証明書を作成
sudo openssl x509 -req -days 365 -in /tmp/pomomate.csr -signkey /etc/ssl/private/pomomate.key -out /etc/ssl/certs/pomomate.crt

# 権限を設定
sudo chmod 600 /etc/ssl/private/pomomate.key
sudo chmod 644 /etc/ssl/certs/pomomate.crt
```

## 監視設定

### Prometheus設定

```yaml
# /etc/prometheus/prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

rule_files:
  - "pomomate_rules.yml"

scrape_configs:
  - job_name: 'pomomate-app'
    static_configs:
      - targets: ['localhost:9090']
    scrape_interval: 5s
    metrics_path: '/metrics'

  - job_name: 'node-exporter'
    static_configs:
      - targets: ['localhost:9100']

  - job_name: 'postgres-exporter'
    static_configs:
      - targets: ['localhost:9187']

  - job_name: 'redis-exporter'
    static_configs:
      - targets: ['localhost:9121']

alerting:
  alertmanagers:
    - static_configs:
        - targets:
          - localhost:9093
```

### Grafanaダッシュボード設定

```bash
# Grafanaをインストール
sudo apt-get install -y software-properties-common
sudo add-apt-repository "deb https://packages.grafana.com/oss/deb stable main"
wget -q -O - https://packages.grafana.com/gpg.key | sudo apt-key add -
sudo apt-get update
sudo apt-get install -y grafana

# Grafanaサービスを開始
sudo systemctl start grafana-server
sudo systemctl enable grafana-server
```

### ログ監視設定

```bash
# Logrotateを設定
sudo nano /etc/logrotate.d/pomomate
```

```conf
/var/log/pomomate/*.log {
    daily
    missingok
    rotate 30
    compress
    delaycompress
    notifempty
    create 644 pomomate pomomate
    postrotate
        pm2 reload pomomate-bytertc
    endscript
}
```

## バックアップ設定

### データベースバックアップ

```bash
# バックアップスクリプトを作成
sudo nano /opt/pomomate/scripts/backup-db.sh
```

```bash
#!/bin/bash

BACKUP_DIR="/opt/backups/postgresql"
DATE=$(date +%Y%m%d_%H%M%S)
DB_NAME="pomomate_production"
DB_USER="pomomate_user"

# バックアップディレクトリを作成
mkdir -p $BACKUP_DIR

# データベースをバックアップ
pg_dump -h localhost -U $DB_USER -d $DB_NAME | gzip > $BACKUP_DIR/pomomate_${DATE}.sql.gz

# 古いバックアップを削除（30日以上）
find $BACKUP_DIR -name "pomomate_*.sql.gz" -mtime +30 -delete

echo "Database backup completed: pomomate_${DATE}.sql.gz"
```

```bash
# 実行権限を付与
sudo chmod +x /opt/pomomate/scripts/backup-db.sh

# Cronジョブを設定
sudo crontab -e
```

```cron
# データベースバックアップ（毎日午前3時）
0 3 * * * /opt/pomomate/scripts/backup-db.sh

# アプリケーションファイルバックアップ（毎週日曜日午前4時）
0 4 * * 0 tar -czf /opt/backups/app/pomomate_$(date +\%Y\%m\%d).tar.gz -C /opt pomomate
```

### Redis バックアップ

```bash
# Redisバックアップスクリプトを作成
sudo nano /opt/pomomate/scripts/backup-redis.sh
```

```bash
#!/bin/bash

BACKUP_DIR="/opt/backups/redis"
DATE=$(date +%Y%m%d_%H%M%S)

# バックアップディレクトリを作成
mkdir -p $BACKUP_DIR

# Redisデータをバックアップ
redis-cli BGSAVE
sleep 5
cp /var/lib/redis/dump.rdb $BACKUP_DIR/redis_${DATE}.rdb

# 古いバックアップを削除（7日以上）
find $BACKUP_DIR -name "redis_*.rdb" -mtime +7 -delete

echo "Redis backup completed: redis_${DATE}.rdb"
```

## トラブルシューティング

### よくある問題と解決方法

#### 1. アプリケーションが起動しない

```bash
# ログを確認
pm2 logs pomomate-bytertc

# プロセス状態を確認
pm2 status

# 設定を確認
pm2 show pomomate-bytertc
```

#### 2. データベース接続エラー

```bash
# PostgreSQL状態を確認
sudo systemctl status postgresql

# 接続テスト
psql -h localhost -U pomomate_user -d pomomate_production

# ログを確認
sudo tail -f /var/log/postgresql/postgresql-*.log
```

#### 3. Redis接続エラー

```bash
# Redis状態を確認
sudo systemctl status redis-server

# 接続テスト
redis-cli ping

# ログを確認
sudo tail -f /var/log/redis/redis-server.log
```

#### 4. Nginx設定エラー

```bash
# 設定をテスト
sudo nginx -t

# Nginxを再起動
sudo systemctl restart nginx

# ログを確認
sudo tail -f /var/log/nginx/error.log
```

### パフォーマンス最適化

#### 1. Node.jsアプリケーション

```bash
# メモリ使用量を確認
pm2 monit

# プロファイリングを有効化
pm2 start ecosystem.config.js --env production --node-args="--inspect"
```

#### 2. データベース最適化

```sql
-- インデックスの確認
SELECT schemaname, tablename, indexname, indexdef 
FROM pg_indexes 
WHERE schemaname = 'public';

-- クエリパフォーマンスの確認
SELECT query, mean_time, calls 
FROM pg_stat_statements 
ORDER BY mean_time DESC 
LIMIT 10;

-- データベース統計の更新
ANALYZE;
```

#### 3. Redis最適化

```bash
# Redis情報を確認
redis-cli info memory
redis-cli info stats

# スロークエリログを確認
redis-cli slowlog get 10
```

### セキュリティチェック

```bash
# セキュリティチェックスクリプトを実行
./scripts/security-check.sh -v -r

# ファイアウォール設定を確認
sudo ufw status

# 開いているポートを確認
sudo netstat -tlnp
```

### 監視とアラート

```bash
# ヘルスチェックを実行
./scripts/health-check.sh

# システムリソースを確認
htop
df -h
free -h

# アプリケーションメトリクスを確認
curl http://localhost:9090/metrics
```

## デプロイチェックリスト

### デプロイ前

- [ ] 環境変数の設定確認
- [ ] データベースマイグレーションの実行
- [ ] SSL証明書の設定
- [ ] バックアップの設定
- [ ] 監視システムの設定
- [ ] セキュリティチェックの実行

### デプロイ後

- [ ] アプリケーションの起動確認
- [ ] ヘルスチェックの実行
- [ ] ログの確認
- [ ] パフォーマンステストの実行
- [ ] セキュリティスキャンの実行
- [ ] バックアップの動作確認

### 定期メンテナンス

- [ ] セキュリティアップデートの適用
- [ ] ログローテーションの確認
- [ ] バックアップの確認
- [ ] パフォーマンス監視
- [ ] SSL証明書の更新確認

---

このガイドに従って、PomoMate-ByteRTCアプリケーションを安全かつ効率的に本番環境にデプロイできます。問題が発生した場合は、トラブルシューティングセクションを参照してください。