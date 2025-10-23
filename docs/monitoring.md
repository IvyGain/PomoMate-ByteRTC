# PomoMate-ByteRTC 監視ガイド

## 概要

このドキュメントでは、PomoMate-ByteRTCアプリケーションの監視システムの設定と運用について説明します。

## 目次

1. [監視アーキテクチャ](#監視アーキテクチャ)
2. [メトリクス収集](#メトリクス収集)
3. [ログ監視](#ログ監視)
4. [アラート設定](#アラート設定)
5. [ダッシュボード](#ダッシュボード)
6. [パフォーマンス監視](#パフォーマンス監視)
7. [セキュリティ監視](#セキュリティ監視)
8. [トラブルシューティング](#トラブルシューティング)

## 監視アーキテクチャ

### 監視スタック

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Application   │───▶│   Prometheus    │───▶│    Grafana      │
│                 │    │                 │    │                 │
│ - Node.js App   │    │ - Metrics Store │    │ - Visualization │
│ - Custom Metrics│    │ - Alertmanager  │    │ - Dashboards    │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         │                       │                       │
         ▼                       ▼                       ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Log System    │    │   Exporters     │    │   Alerting      │
│                 │    │                 │    │                 │
│ - Winston       │    │ - Node Exporter │    │ - Email/Slack   │
│ - Log Files     │    │ - Redis Export  │    │ - PagerDuty     │
│ - ELK Stack     │    │ - Postgres Exp  │    │ - Webhooks      │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

### 監視対象

1. **アプリケーションメトリクス**
   - HTTP リクエスト/レスポンス
   - WebSocket 接続
   - ビジネスロジック（ポモドーロセッション、ユーザー活動）
   - エラー率とレスポンス時間

2. **インフラストラクチャメトリクス**
   - CPU、メモリ、ディスク使用率
   - ネットワーク I/O
   - データベース接続とクエリパフォーマンス
   - Redis パフォーマンス

3. **セキュリティメトリクス**
   - 認証失敗
   - 不正アクセス試行
   - レート制限違反
   - セキュリティイベント

## メトリクス収集

### Prometheusの設定

#### prometheus.yml

```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s
  external_labels:
    cluster: 'pomomate-production'
    environment: 'production'

rule_files:
  - "rules/*.yml"

scrape_configs:
  # PomoMate Application
  - job_name: 'pomomate-app'
    static_configs:
      - targets: ['localhost:9090']
    scrape_interval: 5s
    metrics_path: '/metrics'
    scrape_timeout: 10s

  # Node.js Process Metrics
  - job_name: 'node-exporter'
    static_configs:
      - targets: ['localhost:9100']
    scrape_interval: 15s

  # PostgreSQL Metrics
  - job_name: 'postgres-exporter'
    static_configs:
      - targets: ['localhost:9187']
    scrape_interval: 15s

  # Redis Metrics
  - job_name: 'redis-exporter'
    static_configs:
      - targets: ['localhost:9121']
    scrape_interval: 15s

  # Nginx Metrics
  - job_name: 'nginx-exporter'
    static_configs:
      - targets: ['localhost:9113']
    scrape_interval: 15s

alerting:
  alertmanagers:
    - static_configs:
        - targets:
          - localhost:9093
      scheme: http
      timeout: 10s
      api_version: v1
```

### カスタムメトリクス

#### アプリケーションメトリクス

```typescript
// backend/utils/metrics.ts で定義されているメトリクス

// HTTPメトリクス
http_requests_total: カウンター - 総HTTPリクエスト数
http_request_duration_seconds: ヒストグラム - HTTPリクエスト期間
http_request_size_bytes: ヒストグラム - HTTPリクエストサイズ
http_response_size_bytes: ヒストグラム - HTTPレスポンスサイズ
http_requests_active: ゲージ - アクティブHTTPリクエスト数

// ビジネスメトリクス
pomodoro_sessions_total: カウンター - 総ポモドーロセッション数
pomodoro_sessions_active: ゲージ - アクティブポモドーロセッション数
pomodoro_sessions_completed: カウンター - 完了したポモドーロセッション数
users_active: ゲージ - アクティブユーザー数
voice_rooms_active: ゲージ - アクティブ音声ルーム数
tasks_total: カウンター - 総タスク数
tasks_completed: カウンター - 完了したタスク数

// システムメトリクス
database_connections_active: ゲージ - アクティブDB接続数
database_query_duration_seconds: ヒストグラム - DBクエリ期間
redis_connections_active: ゲージ - アクティブRedis接続数
websocket_connections_active: ゲージ - アクティブWebSocket接続数
memory_usage_bytes: ゲージ - メモリ使用量
cpu_usage_percent: ゲージ - CPU使用率
error_rate: ゲージ - エラー率
```

### メトリクス収集の設定

#### Node Exporter

```bash
# Node Exporterをインストール
wget https://github.com/prometheus/node_exporter/releases/download/v1.6.1/node_exporter-1.6.1.linux-amd64.tar.gz
tar xvfz node_exporter-1.6.1.linux-amd64.tar.gz
sudo mv node_exporter-1.6.1.linux-amd64/node_exporter /usr/local/bin/

# Systemdサービスを作成
sudo tee /etc/systemd/system/node_exporter.service > /dev/null <<EOF
[Unit]
Description=Node Exporter
Wants=network-online.target
After=network-online.target

[Service]
User=node_exporter
Group=node_exporter
Type=simple
ExecStart=/usr/local/bin/node_exporter

[Install]
WantedBy=multi-user.target
EOF

# サービスを開始
sudo systemctl daemon-reload
sudo systemctl start node_exporter
sudo systemctl enable node_exporter
```

#### PostgreSQL Exporter

```bash
# PostgreSQL Exporterをインストール
wget https://github.com/prometheus-community/postgres_exporter/releases/download/v0.13.2/postgres_exporter-0.13.2.linux-amd64.tar.gz
tar xvfz postgres_exporter-0.13.2.linux-amd64.tar.gz
sudo mv postgres_exporter-0.13.2.linux-amd64/postgres_exporter /usr/local/bin/

# 環境変数を設定
sudo tee /etc/systemd/system/postgres_exporter.service > /dev/null <<EOF
[Unit]
Description=PostgreSQL Exporter
Wants=network-online.target
After=network-online.target

[Service]
User=postgres_exporter
Group=postgres_exporter
Type=simple
Environment=DATA_SOURCE_NAME=postgresql://pomomate_user:password@localhost:5432/pomomate_production?sslmode=disable
ExecStart=/usr/local/bin/postgres_exporter

[Install]
WantedBy=multi-user.target
EOF

# サービスを開始
sudo systemctl daemon-reload
sudo systemctl start postgres_exporter
sudo systemctl enable postgres_exporter
```

#### Redis Exporter

```bash
# Redis Exporterをインストール
wget https://github.com/oliver006/redis_exporter/releases/download/v1.53.0/redis_exporter-v1.53.0.linux-amd64.tar.gz
tar xvfz redis_exporter-v1.53.0.linux-amd64.tar.gz
sudo mv redis_exporter-v1.53.0.linux-amd64/redis_exporter /usr/local/bin/

# Systemdサービスを作成
sudo tee /etc/systemd/system/redis_exporter.service > /dev/null <<EOF
[Unit]
Description=Redis Exporter
Wants=network-online.target
After=network-online.target

[Service]
User=redis_exporter
Group=redis_exporter
Type=simple
Environment=REDIS_ADDR=redis://localhost:6379
Environment=REDIS_PASSWORD=your_redis_password
ExecStart=/usr/local/bin/redis_exporter

[Install]
WantedBy=multi-user.target
EOF

# サービスを開始
sudo systemctl daemon-reload
sudo systemctl start redis_exporter
sudo systemctl enable redis_exporter
```

## ログ監視

### ログ設定

#### Winston設定（backend/utils/logger.ts）

```typescript
// ログレベルとカテゴリ
const logLevels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4
};

// ログ出力先
const transports = [
  // コンソール出力
  new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple()
    )
  }),
  
  // ファイル出力（エラーログ）
  new DailyRotateFile({
    filename: 'logs/error-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    level: 'error',
    maxSize: '20m',
    maxFiles: '14d'
  }),
  
  // ファイル出力（全ログ）
  new DailyRotateFile({
    filename: 'logs/combined-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    maxSize: '20m',
    maxFiles: '30d'
  })
];
```

### ログ分析

#### ELK Stack設定

##### Elasticsearch設定

```yaml
# /etc/elasticsearch/elasticsearch.yml
cluster.name: pomomate-logs
node.name: node-1
path.data: /var/lib/elasticsearch
path.logs: /var/log/elasticsearch
network.host: localhost
http.port: 9200
discovery.type: single-node

# JVMヒープサイズ
# /etc/elasticsearch/jvm.options
-Xms1g
-Xmx1g
```

##### Logstash設定

```ruby
# /etc/logstash/conf.d/pomomate.conf
input {
  file {
    path => "/opt/pomomate/logs/*.log"
    start_position => "beginning"
    codec => "json"
  }
}

filter {
  if [level] == "error" {
    mutate {
      add_tag => ["error"]
    }
  }
  
  if [message] =~ /HTTP/ {
    grok {
      match => { "message" => "%{COMBINEDAPACHELOG}" }
    }
  }
  
  date {
    match => [ "timestamp", "ISO8601" ]
  }
}

output {
  elasticsearch {
    hosts => ["localhost:9200"]
    index => "pomomate-logs-%{+YYYY.MM.dd}"
  }
}
```

##### Kibana設定

```yaml
# /etc/kibana/kibana.yml
server.port: 5601
server.host: "localhost"
elasticsearch.hosts: ["http://localhost:9200"]
kibana.index: ".kibana"
```

### ログ監視クエリ

#### 重要なログパターン

```bash
# エラーログの監視
tail -f /opt/pomomate/logs/error-*.log | grep -E "(ERROR|CRITICAL)"

# 認証失敗の監視
grep "Authentication failed" /opt/pomomate/logs/combined-*.log

# パフォーマンス問題の監視
grep "Slow query" /opt/pomomate/logs/combined-*.log

# セキュリティイベントの監視
grep -E "(Security|Unauthorized|Forbidden)" /opt/pomomate/logs/combined-*.log
```

## アラート設定

### Alertmanager設定

#### alertmanager.yml

```yaml
global:
  smtp_smarthost: 'smtp.gmail.com:587'
  smtp_from: 'alerts@your-domain.com'
  smtp_auth_username: 'alerts@your-domain.com'
  smtp_auth_password: 'your-app-password'

route:
  group_by: ['alertname', 'cluster', 'service']
  group_wait: 10s
  group_interval: 10s
  repeat_interval: 1h
  receiver: 'web.hook'
  routes:
  - match:
      severity: critical
    receiver: 'critical-alerts'
  - match:
      severity: warning
    receiver: 'warning-alerts'

receivers:
- name: 'web.hook'
  webhook_configs:
  - url: 'http://localhost:5001/'

- name: 'critical-alerts'
  email_configs:
  - to: 'admin@your-domain.com'
    subject: '[CRITICAL] PomoMate Alert: {{ .GroupLabels.alertname }}'
    body: |
      {{ range .Alerts }}
      Alert: {{ .Annotations.summary }}
      Description: {{ .Annotations.description }}
      Instance: {{ .Labels.instance }}
      Severity: {{ .Labels.severity }}
      {{ end }}
  slack_configs:
  - api_url: 'YOUR_SLACK_WEBHOOK_URL'
    channel: '#alerts'
    title: 'Critical Alert: {{ .GroupLabels.alertname }}'
    text: '{{ range .Alerts }}{{ .Annotations.description }}{{ end }}'

- name: 'warning-alerts'
  email_configs:
  - to: 'team@your-domain.com'
    subject: '[WARNING] PomoMate Alert: {{ .GroupLabels.alertname }}'
    body: |
      {{ range .Alerts }}
      Alert: {{ .Annotations.summary }}
      Description: {{ .Annotations.description }}
      Instance: {{ .Labels.instance }}
      {{ end }}

inhibit_rules:
- source_match:
    severity: 'critical'
  target_match:
    severity: 'warning'
  equal: ['alertname', 'cluster', 'service']
```

### アラートルール

#### rules/pomomate.yml

```yaml
groups:
- name: pomomate.rules
  rules:
  
  # アプリケーション可用性
  - alert: ApplicationDown
    expr: up{job="pomomate-app"} == 0
    for: 1m
    labels:
      severity: critical
    annotations:
      summary: "PomoMate application is down"
      description: "PomoMate application has been down for more than 1 minute."

  # 高いエラー率
  - alert: HighErrorRate
    expr: rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) > 0.05
    for: 5m
    labels:
      severity: critical
    annotations:
      summary: "High error rate detected"
      description: "Error rate is {{ $value | humanizePercentage }} for the last 5 minutes."

  # 高いレスポンス時間
  - alert: HighResponseTime
    expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 2
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High response time detected"
      description: "95th percentile response time is {{ $value }}s for the last 5 minutes."

  # メモリ使用率
  - alert: HighMemoryUsage
    expr: (node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes) / node_memory_MemTotal_bytes > 0.9
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High memory usage"
      description: "Memory usage is {{ $value | humanizePercentage }} for the last 5 minutes."

  # CPU使用率
  - alert: HighCPUUsage
    expr: 100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100) > 80
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High CPU usage"
      description: "CPU usage is {{ $value }}% for the last 5 minutes."

  # ディスク使用率
  - alert: HighDiskUsage
    expr: (node_filesystem_size_bytes - node_filesystem_free_bytes) / node_filesystem_size_bytes > 0.9
    for: 5m
    labels:
      severity: critical
    annotations:
      summary: "High disk usage"
      description: "Disk usage is {{ $value | humanizePercentage }} on {{ $labels.mountpoint }}."

  # データベース接続
  - alert: DatabaseConnectionHigh
    expr: database_connections_active > 80
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High database connections"
      description: "Database connections are {{ $value }}, approaching the limit."

  # Redis接続
  - alert: RedisConnectionHigh
    expr: redis_connected_clients > 100
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High Redis connections"
      description: "Redis connections are {{ $value }}."

  # WebSocket接続
  - alert: WebSocketConnectionHigh
    expr: websocket_connections_active > 1000
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High WebSocket connections"
      description: "WebSocket connections are {{ $value }}."

  # セキュリティアラート
  - alert: AuthenticationFailures
    expr: rate(authentication_failures_total[5m]) > 10
    for: 2m
    labels:
      severity: warning
    annotations:
      summary: "High authentication failure rate"
      description: "Authentication failure rate is {{ $value }} per second."

  - alert: RateLimitViolations
    expr: rate(rate_limit_violations_total[5m]) > 5
    for: 2m
    labels:
      severity: warning
    annotations:
      summary: "High rate limit violations"
      description: "Rate limit violation rate is {{ $value }} per second."

  # ビジネスメトリクス
  - alert: LowActiveUsers
    expr: users_active < 10
    for: 10m
    labels:
      severity: info
    annotations:
      summary: "Low active user count"
      description: "Active users are {{ $value }}, which is unusually low."

  - alert: HighSessionFailureRate
    expr: rate(pomodoro_sessions_failed_total[5m]) / rate(pomodoro_sessions_total[5m]) > 0.1
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "High session failure rate"
      description: "Session failure rate is {{ $value | humanizePercentage }}."
```

## ダッシュボード

### Grafanaダッシュボード設定

#### アプリケーション概要ダッシュボード

```json
{
  "dashboard": {
    "title": "PomoMate Application Overview",
    "panels": [
      {
        "title": "Request Rate",
        "type": "graph",
        "targets": [
          {
            "expr": "rate(http_requests_total[5m])",
            "legendFormat": "{{method}} {{status}}"
          }
        ]
      },
      {
        "title": "Response Time",
        "type": "graph",
        "targets": [
          {
            "expr": "histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))",
            "legendFormat": "95th percentile"
          },
          {
            "expr": "histogram_quantile(0.50, rate(http_request_duration_seconds_bucket[5m]))",
            "legendFormat": "50th percentile"
          }
        ]
      },
      {
        "title": "Active Users",
        "type": "singlestat",
        "targets": [
          {
            "expr": "users_active",
            "legendFormat": "Active Users"
          }
        ]
      },
      {
        "title": "Active Sessions",
        "type": "singlestat",
        "targets": [
          {
            "expr": "pomodoro_sessions_active",
            "legendFormat": "Active Sessions"
          }
        ]
      }
    ]
  }
}
```

#### インフラストラクチャダッシュボード

```json
{
  "dashboard": {
    "title": "PomoMate Infrastructure",
    "panels": [
      {
        "title": "CPU Usage",
        "type": "graph",
        "targets": [
          {
            "expr": "100 - (avg by(instance) (rate(node_cpu_seconds_total{mode=\"idle\"}[5m])) * 100)",
            "legendFormat": "{{instance}}"
          }
        ]
      },
      {
        "title": "Memory Usage",
        "type": "graph",
        "targets": [
          {
            "expr": "(node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes) / node_memory_MemTotal_bytes * 100",
            "legendFormat": "{{instance}}"
          }
        ]
      },
      {
        "title": "Disk Usage",
        "type": "graph",
        "targets": [
          {
            "expr": "(node_filesystem_size_bytes - node_filesystem_free_bytes) / node_filesystem_size_bytes * 100",
            "legendFormat": "{{instance}} {{mountpoint}}"
          }
        ]
      },
      {
        "title": "Network I/O",
        "type": "graph",
        "targets": [
          {
            "expr": "rate(node_network_receive_bytes_total[5m])",
            "legendFormat": "{{instance}} {{device}} RX"
          },
          {
            "expr": "rate(node_network_transmit_bytes_total[5m])",
            "legendFormat": "{{instance}} {{device}} TX"
          }
        ]
      }
    ]
  }
}
```

### カスタムダッシュボード

#### ビジネスメトリクスダッシュボード

```json
{
  "dashboard": {
    "title": "PomoMate Business Metrics",
    "panels": [
      {
        "title": "Pomodoro Sessions",
        "type": "graph",
        "targets": [
          {
            "expr": "rate(pomodoro_sessions_total[5m])",
            "legendFormat": "Sessions per second"
          },
          {
            "expr": "pomodoro_sessions_active",
            "legendFormat": "Active sessions"
          }
        ]
      },
      {
        "title": "Task Completion Rate",
        "type": "graph",
        "targets": [
          {
            "expr": "rate(tasks_completed[5m]) / rate(tasks_total[5m])",
            "legendFormat": "Completion rate"
          }
        ]
      },
      {
        "title": "Voice Room Usage",
        "type": "graph",
        "targets": [
          {
            "expr": "voice_rooms_active",
            "legendFormat": "Active voice rooms"
          }
        ]
      },
      {
        "title": "User Registration",
        "type": "graph",
        "targets": [
          {
            "expr": "rate(user_registrations_total[1h])",
            "legendFormat": "Registrations per hour"
          }
        ]
      }
    ]
  }
}
```

## パフォーマンス監視

### APM（Application Performance Monitoring）

#### Node.js APM設定

```typescript
// backend/utils/apm.ts
import { performance } from 'perf_hooks';

class APMCollector {
  private traces: Map<string, any> = new Map();
  
  startTrace(name: string): string {
    const traceId = `${name}-${Date.now()}-${Math.random()}`;
    this.traces.set(traceId, {
      name,
      startTime: performance.now(),
      spans: []
    });
    return traceId;
  }
  
  addSpan(traceId: string, spanName: string, duration: number, metadata?: any) {
    const trace = this.traces.get(traceId);
    if (trace) {
      trace.spans.push({
        name: spanName,
        duration,
        metadata,
        timestamp: Date.now()
      });
    }
  }
  
  endTrace(traceId: string): any {
    const trace = this.traces.get(traceId);
    if (trace) {
      trace.endTime = performance.now();
      trace.totalDuration = trace.endTime - trace.startTime;
      this.traces.delete(traceId);
      
      // メトリクスに送信
      this.sendToMetrics(trace);
      
      return trace;
    }
  }
  
  private sendToMetrics(trace: any) {
    // Prometheusメトリクスに送信
    metrics.recordTrace(trace.name, trace.totalDuration);
  }
}
```

### データベースパフォーマンス監視

#### スロークエリ監視

```sql
-- PostgreSQL スロークエリログ設定
ALTER SYSTEM SET log_min_duration_statement = 1000;
ALTER SYSTEM SET log_statement = 'all';
ALTER SYSTEM SET log_duration = on;
SELECT pg_reload_conf();

-- スロークエリの確認
SELECT query, mean_time, calls, total_time
FROM pg_stat_statements
WHERE mean_time > 1000
ORDER BY mean_time DESC
LIMIT 10;
```

#### インデックス使用状況監視

```sql
-- インデックス使用統計
SELECT schemaname, tablename, indexname, idx_scan, idx_tup_read, idx_tup_fetch
FROM pg_stat_user_indexes
ORDER BY idx_scan DESC;

-- 未使用インデックス
SELECT schemaname, tablename, indexname, idx_scan
FROM pg_stat_user_indexes
WHERE idx_scan = 0;
```

### Redis パフォーマンス監視

```bash
# Redis情報監視
redis-cli info memory
redis-cli info stats
redis-cli info replication

# スロークエリログ
redis-cli slowlog get 10

# キー分析
redis-cli --bigkeys
redis-cli --memkeys
```

## セキュリティ監視

### セキュリティイベント監視

#### 認証監視

```typescript
// backend/middleware/auth-monitor.ts
export const authMonitor = (req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const { statusCode } = res;
    const { ip, method, originalUrl } = req;
    
    // 認証失敗の監視
    if (statusCode === 401) {
      logger.warn('Authentication failed', {
        ip,
        method,
        url: originalUrl,
        userAgent: req.get('User-Agent'),
        duration
      });
      
      metrics.incrementCounter('authentication_failures_total', {
        method,
        ip: ip.replace(/\./g, '_')
      });
    }
    
    // 不正アクセス試行の監視
    if (statusCode === 403) {
      logger.warn('Unauthorized access attempt', {
        ip,
        method,
        url: originalUrl,
        userAgent: req.get('User-Agent')
      });
      
      metrics.incrementCounter('unauthorized_access_total', {
        method,
        ip: ip.replace(/\./g, '_')
      });
    }
  });
  
  next();
};
```

#### セキュリティスキャン監視

```bash
# 定期的なセキュリティチェック
*/15 * * * * /opt/pomomate/scripts/security-check.sh --quiet --severity high

# ログ監視
*/5 * * * * grep -E "(SECURITY|ATTACK|INTRUSION)" /opt/pomomate/logs/*.log | tail -10
```

### 脅威検知

#### 異常検知ルール

```yaml
# rules/security.yml
groups:
- name: security.rules
  rules:
  
  - alert: SuspiciousActivity
    expr: rate(authentication_failures_total[5m]) > 20
    for: 1m
    labels:
      severity: critical
    annotations:
      summary: "Suspicious authentication activity"
      description: "High rate of authentication failures: {{ $value }} per second"

  - alert: PotentialDDoS
    expr: rate(http_requests_total[1m]) > 1000
    for: 2m
    labels:
      severity: critical
    annotations:
      summary: "Potential DDoS attack"
      description: "Very high request rate: {{ $value }} per second"

  - alert: UnusualUserAgent
    expr: increase(http_requests_total{user_agent=~".*bot.*|.*crawler.*|.*scanner.*"}[5m]) > 100
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "Unusual user agent activity"
      description: "High number of requests from bots/crawlers"
```

## トラブルシューティング

### 監視システムの問題

#### Prometheusが起動しない

```bash
# 設定ファイルの検証
promtool check config /etc/prometheus/prometheus.yml

# ログの確認
sudo journalctl -u prometheus -f

# ディスク容量の確認
df -h /var/lib/prometheus
```

#### メトリクスが収集されない

```bash
# ターゲットの状態確認
curl http://localhost:9090/api/v1/targets

# アプリケーションメトリクスエンドポイントの確認
curl http://localhost:3000/metrics

# ネットワーク接続の確認
telnet localhost 3000
```

#### Grafanaダッシュボードが表示されない

```bash
# Grafanaログの確認
sudo journalctl -u grafana-server -f

# データソース接続の確認
curl http://localhost:3000/api/datasources

# プラグインの確認
grafana-cli plugins list-remote
```

### パフォーマンス問題の診断

#### 高いレスポンス時間

```bash
# アプリケーションプロファイリング
node --inspect=0.0.0.0:9229 dist/server.js

# データベースクエリ分析
SELECT query, mean_time, calls FROM pg_stat_statements ORDER BY mean_time DESC LIMIT 10;

# システムリソース確認
htop
iotop
```

#### メモリリーク

```bash
# Node.jsヒープダンプ
kill -USR2 <node_process_pid>

# メモリ使用量監視
ps aux | grep node
cat /proc/<pid>/status | grep VmRSS
```

### アラートの調整

#### 誤検知の削減

```yaml
# より厳密な条件設定
- alert: HighErrorRate
  expr: rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) > 0.05
  for: 10m  # 期間を延長
  labels:
    severity: warning  # 重要度を下げる
```

#### アラート疲れの防止

```yaml
# 抑制ルール
inhibit_rules:
- source_match:
    alertname: 'ApplicationDown'
  target_match_re:
    alertname: 'High.*'
  equal: ['instance']
```

### 監視データの保持

#### Prometheusデータ保持設定

```bash
# prometheus.yml
global:
  retention: 30d
  retention_size: 50GB
```

#### ログローテーション

```bash
# /etc/logrotate.d/pomomate-monitoring
/var/log/prometheus/*.log {
    daily
    missingok
    rotate 30
    compress
    delaycompress
    notifempty
}

/opt/pomomate/logs/*.log {
    daily
    missingok
    rotate 30
    compress
    delaycompress
    notifempty
    postrotate
        systemctl reload prometheus
    endscript
}
```

---

この監視ガイドに従って、PomoMate-ByteRTCアプリケーションの包括的な監視システムを構築し、運用できます。定期的な監視データの確認とアラートの調整を行い、システムの健全性を維持してください。