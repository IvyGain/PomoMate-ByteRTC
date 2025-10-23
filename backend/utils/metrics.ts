import { Request, Response } from 'express';
import { performance } from 'perf_hooks';
import os from 'os';
import process from 'process';
import { EventEmitter } from 'events';
import logger from './logger';

// Metric types
export enum MetricType {
  COUNTER = 'counter',
  GAUGE = 'gauge',
  HISTOGRAM = 'histogram',
  SUMMARY = 'summary'
}

// Metric categories
export enum MetricCategory {
  HTTP = 'http',
  DATABASE = 'database',
  REDIS = 'redis',
  WEBSOCKET = 'websocket',
  BYTERTC = 'bytertc',
  BUSINESS = 'business',
  SYSTEM = 'system',
  SECURITY = 'security'
}

// Metric interfaces
export interface Metric {
  name: string;
  type: MetricType;
  category: MetricCategory;
  value: number;
  timestamp: number;
  labels?: Record<string, string>;
  help?: string;
}

export interface CounterMetric extends Metric {
  type: MetricType.COUNTER;
}

export interface GaugeMetric extends Metric {
  type: MetricType.GAUGE;
}

export interface HistogramMetric extends Metric {
  type: MetricType.HISTOGRAM;
  buckets: number[];
  sum: number;
  count: number;
}

export interface SummaryMetric extends Metric {
  type: MetricType.SUMMARY;
  quantiles: Record<string, number>;
  sum: number;
  count: number;
}

// Performance tracking
export interface PerformanceMetrics {
  responseTime: number;
  memoryUsage: NodeJS.MemoryUsage;
  cpuUsage: NodeJS.CpuUsage;
  eventLoopDelay: number;
  activeHandles: number;
  activeRequests: number;
}

// Business metrics
export interface BusinessMetrics {
  activeUsers: number;
  activeSessions: number;
  activeRooms: number;
  totalTasks: number;
  completedTasks: number;
  totalPomodoros: number;
  completedPomodoros: number;
}

// HTTP metrics
export interface HttpMetrics {
  requestCount: number;
  responseTime: number;
  errorRate: number;
  statusCodes: Record<string, number>;
  endpoints: Record<string, number>;
}

// Database metrics
export interface DatabaseMetrics {
  connectionCount: number;
  queryCount: number;
  queryTime: number;
  errorCount: number;
  slowQueries: number;
}

// Redis metrics
export interface RedisMetrics {
  connectionCount: number;
  commandCount: number;
  commandTime: number;
  errorCount: number;
  memoryUsage: number;
  keyCount: number;
}

// WebSocket metrics
export interface WebSocketMetrics {
  connectionCount: number;
  messageCount: number;
  errorCount: number;
  roomCount: number;
  broadcastCount: number;
}

// ByteRTC metrics
export interface ByteRTCMetrics {
  roomCount: number;
  participantCount: number;
  streamCount: number;
  errorCount: number;
  connectionTime: number;
}

class MetricsCollector extends EventEmitter {
  private metrics: Map<string, Metric> = new Map();
  private counters: Map<string, number> = new Map();
  private gauges: Map<string, number> = new Map();
  private histograms: Map<string, { values: number[]; buckets: number[] }> = new Map();
  private summaries: Map<string, { values: number[]; quantiles: number[] }> = new Map();
  
  private startTime: number;
  private lastCpuUsage: NodeJS.CpuUsage;
  private eventLoopStart: number;
  
  // Metric storage
  private httpMetrics: HttpMetrics = {
    requestCount: 0,
    responseTime: 0,
    errorRate: 0,
    statusCodes: {},
    endpoints: {}
  };
  
  private databaseMetrics: DatabaseMetrics = {
    connectionCount: 0,
    queryCount: 0,
    queryTime: 0,
    errorCount: 0,
    slowQueries: 0
  };
  
  private redisMetrics: RedisMetrics = {
    connectionCount: 0,
    commandCount: 0,
    commandTime: 0,
    errorCount: 0,
    memoryUsage: 0,
    keyCount: 0
  };
  
  private webSocketMetrics: WebSocketMetrics = {
    connectionCount: 0,
    messageCount: 0,
    errorCount: 0,
    roomCount: 0,
    broadcastCount: 0
  };
  
  private byteRTCMetrics: ByteRTCMetrics = {
    roomCount: 0,
    participantCount: 0,
    streamCount: 0,
    errorCount: 0,
    connectionTime: 0
  };
  
  private businessMetrics: BusinessMetrics = {
    activeUsers: 0,
    activeSessions: 0,
    activeRooms: 0,
    totalTasks: 0,
    completedTasks: 0,
    totalPomodoros: 0,
    completedPomodoros: 0
  };

  constructor() {
    super();
    this.startTime = Date.now();
    this.lastCpuUsage = process.cpuUsage();
    this.eventLoopStart = performance.now();
    
    this.initializeDefaultMetrics();
    this.startPeriodicCollection();
  }

  private initializeDefaultMetrics(): void {
    // Initialize default counters
    this.counter('http_requests_total', MetricCategory.HTTP, 'Total HTTP requests');
    this.counter('database_queries_total', MetricCategory.DATABASE, 'Total database queries');
    this.counter('redis_commands_total', MetricCategory.REDIS, 'Total Redis commands');
    this.counter('websocket_messages_total', MetricCategory.WEBSOCKET, 'Total WebSocket messages');
    this.counter('bytertc_events_total', MetricCategory.BYTERTC, 'Total ByteRTC events');
    
    // Initialize default gauges
    this.gauge('memory_usage_bytes', MetricCategory.SYSTEM, 'Memory usage in bytes');
    this.gauge('cpu_usage_percent', MetricCategory.SYSTEM, 'CPU usage percentage');
    this.gauge('active_connections', MetricCategory.SYSTEM, 'Active connections');
    this.gauge('event_loop_delay_ms', MetricCategory.SYSTEM, 'Event loop delay in milliseconds');
  }

  private startPeriodicCollection(): void {
    // Collect system metrics every 10 seconds
    setInterval(() => {
      this.collectSystemMetrics();
    }, 10000);

    // Collect business metrics every 30 seconds
    setInterval(() => {
      this.collectBusinessMetrics();
    }, 30000);

    // Emit metrics every 60 seconds
    setInterval(() => {
      this.emitMetrics();
    }, 60000);
  }

  // Counter methods
  public counter(name: string, category: MetricCategory, help?: string, labels?: Record<string, string>): void {
    const key = this.getMetricKey(name, labels);
    const current = this.counters.get(key) || 0;
    this.counters.set(key, current + 1);
    
    this.updateMetric(name, MetricType.COUNTER, category, current + 1, help, labels);
  }

  public incrementCounter(name: string, value: number = 1, labels?: Record<string, string>): void {
    const key = this.getMetricKey(name, labels);
    const current = this.counters.get(key) || 0;
    this.counters.set(key, current + value);
    
    this.updateMetric(name, MetricType.COUNTER, MetricCategory.SYSTEM, current + value, undefined, labels);
  }

  // Gauge methods
  public gauge(name: string, category: MetricCategory, help?: string, labels?: Record<string, string>): void {
    this.updateMetric(name, MetricType.GAUGE, category, 0, help, labels);
  }

  public setGauge(name: string, value: number, labels?: Record<string, string>): void {
    const key = this.getMetricKey(name, labels);
    this.gauges.set(key, value);
    
    this.updateMetric(name, MetricType.GAUGE, MetricCategory.SYSTEM, value, undefined, labels);
  }

  public incrementGauge(name: string, value: number = 1, labels?: Record<string, string>): void {
    const key = this.getMetricKey(name, labels);
    const current = this.gauges.get(key) || 0;
    this.gauges.set(key, current + value);
    
    this.updateMetric(name, MetricType.GAUGE, MetricCategory.SYSTEM, current + value, undefined, labels);
  }

  public decrementGauge(name: string, value: number = 1, labels?: Record<string, string>): void {
    this.incrementGauge(name, -value, labels);
  }

  // Histogram methods
  public histogram(name: string, category: MetricCategory, buckets: number[] = [0.1, 0.5, 1, 2.5, 5, 10], help?: string): void {
    const key = this.getMetricKey(name);
    this.histograms.set(key, { values: [], buckets });
    
    this.updateMetric(name, MetricType.HISTOGRAM, category, 0, help);
  }

  public observeHistogram(name: string, value: number, labels?: Record<string, string>): void {
    const key = this.getMetricKey(name, labels);
    const histogram = this.histograms.get(key);
    
    if (histogram) {
      histogram.values.push(value);
      
      // Keep only last 1000 values for memory efficiency
      if (histogram.values.length > 1000) {
        histogram.values = histogram.values.slice(-1000);
      }
      
      const sum = histogram.values.reduce((a, b) => a + b, 0);
      const count = histogram.values.length;
      
      this.updateMetric(name, MetricType.HISTOGRAM, MetricCategory.SYSTEM, value, undefined, labels, {
        buckets: histogram.buckets,
        sum,
        count
      });
    }
  }

  // Summary methods
  public summary(name: string, category: MetricCategory, quantiles: number[] = [0.5, 0.9, 0.95, 0.99], help?: string): void {
    const key = this.getMetricKey(name);
    this.summaries.set(key, { values: [], quantiles });
    
    this.updateMetric(name, MetricType.SUMMARY, category, 0, help);
  }

  public observeSummary(name: string, value: number, labels?: Record<string, string>): void {
    const key = this.getMetricKey(name, labels);
    const summary = this.summaries.get(key);
    
    if (summary) {
      summary.values.push(value);
      
      // Keep only last 1000 values for memory efficiency
      if (summary.values.length > 1000) {
        summary.values = summary.values.slice(-1000);
      }
      
      const sortedValues = [...summary.values].sort((a, b) => a - b);
      const quantiles: Record<string, number> = {};
      
      summary.quantiles.forEach(q => {
        const index = Math.ceil(q * sortedValues.length) - 1;
        quantiles[q.toString()] = sortedValues[Math.max(0, index)];
      });
      
      const sum = summary.values.reduce((a, b) => a + b, 0);
      const count = summary.values.length;
      
      this.updateMetric(name, MetricType.SUMMARY, MetricCategory.SYSTEM, value, undefined, labels, {
        quantiles,
        sum,
        count
      });
    }
  }

  // HTTP metrics
  public recordHttpRequest(req: Request, res: Response, responseTime: number): void {
    this.httpMetrics.requestCount++;
    this.httpMetrics.responseTime = (this.httpMetrics.responseTime + responseTime) / 2; // Moving average
    
    // Status code tracking
    const statusCode = res.statusCode.toString();
    this.httpMetrics.statusCodes[statusCode] = (this.httpMetrics.statusCodes[statusCode] || 0) + 1;
    
    // Endpoint tracking
    const endpoint = `${req.method} ${req.route?.path || req.path}`;
    this.httpMetrics.endpoints[endpoint] = (this.httpMetrics.endpoints[endpoint] || 0) + 1;
    
    // Error rate calculation
    if (res.statusCode >= 400) {
      this.httpMetrics.errorRate = (this.httpMetrics.errorRate * (this.httpMetrics.requestCount - 1) + 1) / this.httpMetrics.requestCount;
    } else {
      this.httpMetrics.errorRate = (this.httpMetrics.errorRate * (this.httpMetrics.requestCount - 1)) / this.httpMetrics.requestCount;
    }
    
    // Update metrics
    this.incrementCounter('http_requests_total', 1, { method: req.method, status: statusCode });
    this.observeHistogram('http_request_duration_seconds', responseTime / 1000, { method: req.method });
    this.setGauge('http_requests_in_flight', this.httpMetrics.requestCount);
  }

  // Database metrics
  public recordDatabaseQuery(operation: string, table: string, duration: number, success: boolean = true): void {
    this.databaseMetrics.queryCount++;
    this.databaseMetrics.queryTime = (this.databaseMetrics.queryTime + duration) / 2; // Moving average
    
    if (!success) {
      this.databaseMetrics.errorCount++;
    }
    
    if (duration > 1000) { // Slow query threshold: 1 second
      this.databaseMetrics.slowQueries++;
    }
    
    // Update metrics
    this.incrementCounter('database_queries_total', 1, { operation, table, status: success ? 'success' : 'error' });
    this.observeHistogram('database_query_duration_seconds', duration / 1000, { operation, table });
    this.setGauge('database_connections_active', this.databaseMetrics.connectionCount);
  }

  // Redis metrics
  public recordRedisCommand(command: string, duration: number, success: boolean = true): void {
    this.redisMetrics.commandCount++;
    this.redisMetrics.commandTime = (this.redisMetrics.commandTime + duration) / 2; // Moving average
    
    if (!success) {
      this.redisMetrics.errorCount++;
    }
    
    // Update metrics
    this.incrementCounter('redis_commands_total', 1, { command, status: success ? 'success' : 'error' });
    this.observeHistogram('redis_command_duration_seconds', duration / 1000, { command });
    this.setGauge('redis_connections_active', this.redisMetrics.connectionCount);
  }

  // WebSocket metrics
  public recordWebSocketEvent(event: string, roomId?: string): void {
    this.webSocketMetrics.messageCount++;
    
    if (event === 'connection') {
      this.webSocketMetrics.connectionCount++;
    } else if (event === 'disconnect') {
      this.webSocketMetrics.connectionCount--;
    } else if (event === 'error') {
      this.webSocketMetrics.errorCount++;
    } else if (event === 'broadcast') {
      this.webSocketMetrics.broadcastCount++;
    }
    
    // Update metrics
    this.incrementCounter('websocket_messages_total', 1, { event, room: roomId || 'unknown' });
    this.setGauge('websocket_connections_active', this.webSocketMetrics.connectionCount);
  }

  // ByteRTC metrics
  public recordByteRTCEvent(event: string, roomId: string, duration?: number): void {
    if (event === 'room_created') {
      this.byteRTCMetrics.roomCount++;
    } else if (event === 'room_destroyed') {
      this.byteRTCMetrics.roomCount--;
    } else if (event === 'user_joined') {
      this.byteRTCMetrics.participantCount++;
    } else if (event === 'user_left') {
      this.byteRTCMetrics.participantCount--;
    } else if (event === 'stream_published') {
      this.byteRTCMetrics.streamCount++;
    } else if (event === 'stream_unpublished') {
      this.byteRTCMetrics.streamCount--;
    } else if (event === 'error') {
      this.byteRTCMetrics.errorCount++;
    }
    
    if (duration) {
      this.byteRTCMetrics.connectionTime = (this.byteRTCMetrics.connectionTime + duration) / 2;
    }
    
    // Update metrics
    this.incrementCounter('bytertc_events_total', 1, { event, room: roomId });
    this.setGauge('bytertc_rooms_active', this.byteRTCMetrics.roomCount);
    this.setGauge('bytertc_participants_active', this.byteRTCMetrics.participantCount);
  }

  // Business metrics
  public updateBusinessMetrics(metrics: Partial<BusinessMetrics>): void {
    Object.assign(this.businessMetrics, metrics);
    
    // Update gauge metrics
    this.setGauge('business_active_users', this.businessMetrics.activeUsers);
    this.setGauge('business_active_sessions', this.businessMetrics.activeSessions);
    this.setGauge('business_active_rooms', this.businessMetrics.activeRooms);
    this.setGauge('business_total_tasks', this.businessMetrics.totalTasks);
    this.setGauge('business_completed_tasks', this.businessMetrics.completedTasks);
    this.setGauge('business_total_pomodoros', this.businessMetrics.totalPomodoros);
    this.setGauge('business_completed_pomodoros', this.businessMetrics.completedPomodoros);
  }

  // System metrics collection
  private collectSystemMetrics(): void {
    const memUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage(this.lastCpuUsage);
    this.lastCpuUsage = process.cpuUsage();
    
    // Memory metrics
    this.setGauge('memory_usage_bytes', memUsage.heapUsed, { type: 'heap_used' });
    this.setGauge('memory_usage_bytes', memUsage.heapTotal, { type: 'heap_total' });
    this.setGauge('memory_usage_bytes', memUsage.rss, { type: 'rss' });
    this.setGauge('memory_usage_bytes', memUsage.external, { type: 'external' });
    
    // CPU metrics
    const cpuPercent = (cpuUsage.user + cpuUsage.system) / 1000000 * 100; // Convert to percentage
    this.setGauge('cpu_usage_percent', cpuPercent);
    
    // Event loop delay
    const eventLoopDelay = performance.now() - this.eventLoopStart;
    this.setGauge('event_loop_delay_ms', eventLoopDelay);
    this.eventLoopStart = performance.now();
    
    // Process metrics
    this.setGauge('process_uptime_seconds', process.uptime());
    this.setGauge('nodejs_active_handles', (process as any)._getActiveHandles().length);
    this.setGauge('nodejs_active_requests', (process as any)._getActiveRequests().length);
    
    // OS metrics
    this.setGauge('os_free_memory_bytes', os.freemem());
    this.setGauge('os_total_memory_bytes', os.totalmem());
    this.setGauge('os_load_average', os.loadavg()[0], { period: '1m' });
    this.setGauge('os_load_average', os.loadavg()[1], { period: '5m' });
    this.setGauge('os_load_average', os.loadavg()[2], { period: '15m' });
  }

  private collectBusinessMetrics(): void {
    // This would typically query the database for current business metrics
    // For now, we'll emit an event that other parts of the application can listen to
    this.emit('collect_business_metrics');
  }

  // Utility methods
  private getMetricKey(name: string, labels?: Record<string, string>): string {
    if (!labels || Object.keys(labels).length === 0) {
      return name;
    }
    
    const labelStr = Object.entries(labels)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}="${value}"`)
      .join(',');
    
    return `${name}{${labelStr}}`;
  }

  private updateMetric(
    name: string,
    type: MetricType,
    category: MetricCategory,
    value: number,
    help?: string,
    labels?: Record<string, string>,
    extra?: any
  ): void {
    const key = this.getMetricKey(name, labels);
    
    const metric: Metric = {
      name,
      type,
      category,
      value,
      timestamp: Date.now(),
      labels,
      help,
      ...extra
    };
    
    this.metrics.set(key, metric);
  }

  private emitMetrics(): void {
    const allMetrics = Array.from(this.metrics.values());
    this.emit('metrics', allMetrics);
    
    // Log metrics summary
    logger.info('Metrics collected', {
      category: 'SYSTEM',
      metadata: {
        totalMetrics: allMetrics.length,
        httpRequests: this.httpMetrics.requestCount,
        dbQueries: this.databaseMetrics.queryCount,
        wsConnections: this.webSocketMetrics.connectionCount,
        activeUsers: this.businessMetrics.activeUsers
      }
    });
  }

  // Public getters
  public getAllMetrics(): Metric[] {
    return Array.from(this.metrics.values());
  }

  public getMetricsByCategory(category: MetricCategory): Metric[] {
    return this.getAllMetrics().filter(metric => metric.category === category);
  }

  public getHttpMetrics(): HttpMetrics {
    return { ...this.httpMetrics };
  }

  public getDatabaseMetrics(): DatabaseMetrics {
    return { ...this.databaseMetrics };
  }

  public getRedisMetrics(): RedisMetrics {
    return { ...this.redisMetrics };
  }

  public getWebSocketMetrics(): WebSocketMetrics {
    return { ...this.webSocketMetrics };
  }

  public getByteRTCMetrics(): ByteRTCMetrics {
    return { ...this.byteRTCMetrics };
  }

  public getBusinessMetrics(): BusinessMetrics {
    return { ...this.businessMetrics };
  }

  public getPerformanceMetrics(): PerformanceMetrics {
    const memUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();
    
    return {
      responseTime: this.httpMetrics.responseTime,
      memoryUsage,
      cpuUsage,
      eventLoopDelay: performance.now() - this.eventLoopStart,
      activeHandles: (process as any)._getActiveHandles().length,
      activeRequests: (process as any)._getActiveRequests().length
    };
  }

  // Prometheus format export
  public toPrometheusFormat(): string {
    const lines: string[] = [];
    const metricGroups = new Map<string, Metric[]>();
    
    // Group metrics by name
    this.getAllMetrics().forEach(metric => {
      if (!metricGroups.has(metric.name)) {
        metricGroups.set(metric.name, []);
      }
      metricGroups.get(metric.name)!.push(metric);
    });
    
    // Generate Prometheus format
    metricGroups.forEach((metrics, name) => {
      const firstMetric = metrics[0];
      
      if (firstMetric.help) {
        lines.push(`# HELP ${name} ${firstMetric.help}`);
      }
      lines.push(`# TYPE ${name} ${firstMetric.type}`);
      
      metrics.forEach(metric => {
        const labels = metric.labels ? 
          Object.entries(metric.labels)
            .map(([key, value]) => `${key}="${value}"`)
            .join(',') : '';
        
        const labelStr = labels ? `{${labels}}` : '';
        lines.push(`${name}${labelStr} ${metric.value} ${metric.timestamp}`);
      });
      
      lines.push('');
    });
    
    return lines.join('\n');
  }

  // Health check
  public healthCheck(): { status: string; details: any } {
    const now = Date.now();
    const recentMetrics = this.getAllMetrics().filter(m => now - m.timestamp < 60000); // Last minute
    
    return {
      status: recentMetrics.length > 0 ? 'healthy' : 'unhealthy',
      details: {
        totalMetrics: this.metrics.size,
        recentMetrics: recentMetrics.length,
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
        categories: Object.values(MetricCategory).map(cat => ({
          category: cat,
          count: this.getMetricsByCategory(cat).length
        }))
      }
    };
  }

  // Reset metrics (useful for testing)
  public reset(): void {
    this.metrics.clear();
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
    this.summaries.clear();
    
    // Reset metric objects
    this.httpMetrics = { requestCount: 0, responseTime: 0, errorRate: 0, statusCodes: {}, endpoints: {} };
    this.databaseMetrics = { connectionCount: 0, queryCount: 0, queryTime: 0, errorCount: 0, slowQueries: 0 };
    this.redisMetrics = { connectionCount: 0, commandCount: 0, commandTime: 0, errorCount: 0, memoryUsage: 0, keyCount: 0 };
    this.webSocketMetrics = { connectionCount: 0, messageCount: 0, errorCount: 0, roomCount: 0, broadcastCount: 0 };
    this.byteRTCMetrics = { roomCount: 0, participantCount: 0, streamCount: 0, errorCount: 0, connectionTime: 0 };
    this.businessMetrics = { activeUsers: 0, activeSessions: 0, activeRooms: 0, totalTasks: 0, completedTasks: 0, totalPomodoros: 0, completedPomodoros: 0 };
    
    this.initializeDefaultMetrics();
  }
}

// Create singleton instance
const metrics = new MetricsCollector();

// Export metrics instance and types
export { metrics };