import { Request, Response, NextFunction } from 'express';
import { performance, PerformanceObserver } from 'perf_hooks';
import os from 'os';
import process from 'process';
import logger from './logger';
import metrics from './metrics';

// Performance configuration interface
interface PerformanceConfig {
  enabled: boolean;
  enableDetailedMetrics: boolean;
  enableMemoryTracking: boolean;
  enableCPUTracking: boolean;
  enableDatabaseTracking: boolean;
  enableNetworkTracking: boolean;
  enableGCTracking: boolean;
  slowRequestThreshold: number;
  memoryWarningThreshold: number;
  cpuWarningThreshold: number;
  sampleRate: number;
  maxMetricsHistory: number;
  enableRealTimeMonitoring: boolean;
  monitoringInterval: number;
  enableAlerts: boolean;
  alertThresholds: {
    responseTime: number;
    memoryUsage: number;
    cpuUsage: number;
    errorRate: number;
  };
}

// Performance metrics interface
interface PerformanceMetrics {
  timestamp: number;
  requestId?: string;
  method?: string;
  url?: string;
  statusCode?: number;
  responseTime: number;
  memoryUsage: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
    external: number;
  };
  cpuUsage: {
    user: number;
    system: number;
  };
  eventLoopLag?: number;
  gcMetrics?: {
    type: string;
    duration: number;
    before: number;
    after: number;
  };
  databaseMetrics?: {
    queryCount: number;
    totalQueryTime: number;
    slowQueries: number;
  };
  networkMetrics?: {
    bytesIn: number;
    bytesOut: number;
    connections: number;
  };
}

// Performance alert interface
interface PerformanceAlert {
  type: 'warning' | 'critical';
  metric: string;
  value: number;
  threshold: number;
  timestamp: number;
  message: string;
}

class PerformanceMonitor {
  private config: PerformanceConfig;
  private metricsHistory: PerformanceMetrics[] = [];
  private alerts: PerformanceAlert[] = [];
  private performanceObserver: PerformanceObserver | null = null;
  private monitoringTimer: NodeJS.Timeout | null = null;
  private requestStartTimes: Map<string, number> = new Map();
  private gcMetrics: any[] = [];
  private lastCPUUsage = process.cpuUsage();
  private lastCPUTime = Date.now();

  constructor() {
    this.config = this.getConfig();
    this.initializePerformanceObserver();
    this.initializeGCTracking();
    this.startRealTimeMonitoring();
  }

  private getConfig(): PerformanceConfig {
    return {
      enabled: process.env.PERFORMANCE_MONITORING !== 'false',
      enableDetailedMetrics: process.env.PERFORMANCE_DETAILED === 'true',
      enableMemoryTracking: process.env.PERFORMANCE_MEMORY !== 'false',
      enableCPUTracking: process.env.PERFORMANCE_CPU !== 'false',
      enableDatabaseTracking: process.env.PERFORMANCE_DATABASE === 'true',
      enableNetworkTracking: process.env.PERFORMANCE_NETWORK === 'true',
      enableGCTracking: process.env.PERFORMANCE_GC === 'true',
      slowRequestThreshold: parseInt(process.env.PERFORMANCE_SLOW_THRESHOLD || '1000'), // 1 second
      memoryWarningThreshold: parseInt(process.env.PERFORMANCE_MEMORY_THRESHOLD || '500'), // 500MB
      cpuWarningThreshold: parseInt(process.env.PERFORMANCE_CPU_THRESHOLD || '80'), // 80%
      sampleRate: parseFloat(process.env.PERFORMANCE_SAMPLE_RATE || '1.0'), // 100%
      maxMetricsHistory: parseInt(process.env.PERFORMANCE_HISTORY_SIZE || '1000'),
      enableRealTimeMonitoring: process.env.PERFORMANCE_REALTIME === 'true',
      monitoringInterval: parseInt(process.env.PERFORMANCE_INTERVAL || '30000'), // 30 seconds
      enableAlerts: process.env.PERFORMANCE_ALERTS !== 'false',
      alertThresholds: {
        responseTime: parseInt(process.env.PERFORMANCE_ALERT_RESPONSE_TIME || '2000'), // 2 seconds
        memoryUsage: parseInt(process.env.PERFORMANCE_ALERT_MEMORY || '1000'), // 1GB
        cpuUsage: parseInt(process.env.PERFORMANCE_ALERT_CPU || '90'), // 90%
        errorRate: parseInt(process.env.PERFORMANCE_ALERT_ERROR_RATE || '5') // 5%
      }
    };
  }

  private initializePerformanceObserver(): void {
    if (!this.config.enabled) {
      return;
    }

    try {
      this.performanceObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        entries.forEach((entry) => {
          this.processPerformanceEntry(entry);
        });
      });

      this.performanceObserver.observe({ entryTypes: ['measure', 'navigation', 'resource'] });
    } catch (error) {
      logger.error('Failed to initialize performance observer', { error });
    }
  }

  private initializeGCTracking(): void {
    if (!this.config.enabled || !this.config.enableGCTracking) {
      return;
    }

    try {
      const v8 = require('v8');
      
      // Track GC events
      if (v8.getHeapStatistics) {
        setInterval(() => {
          const heapStats = v8.getHeapStatistics();
          this.recordGCMetrics(heapStats);
        }, 10000); // Every 10 seconds
      }
    } catch (error) {
      logger.warn('GC tracking not available', { error });
    }
  }

  private startRealTimeMonitoring(): void {
    if (!this.config.enabled || !this.config.enableRealTimeMonitoring) {
      return;
    }

    this.monitoringTimer = setInterval(() => {
      this.collectSystemMetrics();
    }, this.config.monitoringInterval);
  }

  // Main performance middleware
  public middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled || Math.random() > this.config.sampleRate) {
        return next();
      }

      const requestId = (req as any).id || this.generateRequestId();
      const startTime = performance.now();
      const startMemory = process.memoryUsage();
      const startCPU = process.cpuUsage();

      // Store start time
      this.requestStartTimes.set(requestId, startTime);

      // Mark performance start
      performance.mark(`request-start-${requestId}`);

      // Intercept response to measure performance
      res.on('finish', () => {
        try {
          const endTime = performance.now();
          const responseTime = endTime - startTime;
          const endMemory = process.memoryUsage();
          const endCPU = process.cpuUsage(startCPU);

          // Mark performance end and measure
          performance.mark(`request-end-${requestId}`);
          performance.measure(`request-${requestId}`, `request-start-${requestId}`, `request-end-${requestId}`);

          // Create performance metrics
          const metrics: PerformanceMetrics = {
            timestamp: Date.now(),
            requestId,
            method: req.method,
            url: req.originalUrl || req.url,
            statusCode: res.statusCode,
            responseTime,
            memoryUsage: {
              rss: endMemory.rss,
              heapUsed: endMemory.heapUsed,
              heapTotal: endMemory.heapTotal,
              external: endMemory.external
            },
            cpuUsage: {
              user: endCPU.user / 1000, // Convert to milliseconds
              system: endCPU.system / 1000
            }
          };

          // Add detailed metrics if enabled
          if (this.config.enableDetailedMetrics) {
            metrics.eventLoopLag = this.measureEventLoopLag();
          }

          // Record metrics
          this.recordMetrics(metrics);

          // Check for slow requests
          if (responseTime > this.config.slowRequestThreshold) {
            this.handleSlowRequest(metrics);
          }

          // Record metrics in external system
          if (global.metrics) {
            global.metrics.recordPerformance('request_duration', responseTime);
            global.metrics.recordPerformance('memory_usage', endMemory.heapUsed);
          }

          // Clean up
          this.requestStartTimes.delete(requestId);
          performance.clearMarks(`request-start-${requestId}`);
          performance.clearMarks(`request-end-${requestId}`);
          performance.clearMeasures(`request-${requestId}`);

        } catch (error) {
          logger.error('Performance measurement error', { error, requestId });
        }
      });

      next();
    };
  }

  // Database performance tracking
  public trackDatabaseQuery(queryType: string, duration: number, query?: string): void {
    if (!this.config.enabled || !this.config.enableDatabaseTracking) {
      return;
    }

    try {
      const metrics = {
        timestamp: Date.now(),
        type: 'database',
        queryType,
        duration,
        query: this.sanitizeQuery(query)
      };

      logger.debug('Database query performance', {
        category: 'performance',
        ...metrics
      });

      // Record in external metrics system
      if (global.metrics) {
        global.metrics.recordPerformance('db_query_duration', duration);
        global.metrics.incrementCounter('db_queries_total', { type: queryType });
      }

      // Check for slow queries
      if (duration > 1000) { // 1 second threshold
        logger.warn('Slow database query detected', {
          category: 'performance',
          ...metrics
        });

        if (this.config.enableAlerts) {
          this.createAlert('warning', 'slow_database_query', duration, 1000, 
            `Slow database query: ${queryType} took ${duration}ms`);
        }
      }

    } catch (error) {
      logger.error('Database performance tracking error', { error });
    }
  }

  // Network performance tracking
  public trackNetworkRequest(url: string, method: string, duration: number, statusCode: number, size?: number): void {
    if (!this.config.enabled || !this.config.enableNetworkTracking) {
      return;
    }

    try {
      const metrics = {
        timestamp: Date.now(),
        type: 'network',
        url,
        method,
        duration,
        statusCode,
        size
      };

      logger.debug('Network request performance', {
        category: 'performance',
        ...metrics
      });

      // Record in external metrics system
      if (global.metrics) {
        global.metrics.recordPerformance('network_request_duration', duration);
        global.metrics.incrementCounter('network_requests_total', { method, status: statusCode.toString() });
        
        if (size) {
          global.metrics.recordPerformance('network_request_size', size);
        }
      }

    } catch (error) {
      logger.error('Network performance tracking error', { error });
    }
  }

  // Memory usage tracking
  public trackMemoryUsage(): void {
    if (!this.config.enabled || !this.config.enableMemoryTracking) {
      return;
    }

    try {
      const memoryUsage = process.memoryUsage();
      const heapUsedMB = memoryUsage.heapUsed / 1024 / 1024;

      logger.debug('Memory usage', {
        category: 'performance',
        memoryUsage: {
          rss: Math.round(memoryUsage.rss / 1024 / 1024),
          heapUsed: Math.round(heapUsedMB),
          heapTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024),
          external: Math.round(memoryUsage.external / 1024 / 1024)
        }
      });

      // Record in external metrics system
      if (global.metrics) {
        global.metrics.recordPerformance('memory_heap_used', memoryUsage.heapUsed);
        global.metrics.recordPerformance('memory_heap_total', memoryUsage.heapTotal);
        global.metrics.recordPerformance('memory_rss', memoryUsage.rss);
      }

      // Check memory warning threshold
      if (heapUsedMB > this.config.memoryWarningThreshold) {
        logger.warn('High memory usage detected', {
          category: 'performance',
          heapUsedMB,
          threshold: this.config.memoryWarningThreshold
        });

        if (this.config.enableAlerts) {
          this.createAlert('warning', 'high_memory_usage', heapUsedMB, this.config.memoryWarningThreshold,
            `High memory usage: ${Math.round(heapUsedMB)}MB`);
        }
      }

    } catch (error) {
      logger.error('Memory tracking error', { error });
    }
  }

  // CPU usage tracking
  public trackCPUUsage(): void {
    if (!this.config.enabled || !this.config.enableCPUTracking) {
      return;
    }

    try {
      const currentCPUUsage = process.cpuUsage(this.lastCPUUsage);
      const currentTime = Date.now();
      const timeDiff = currentTime - this.lastCPUTime;

      const cpuPercent = ((currentCPUUsage.user + currentCPUUsage.system) / 1000 / timeDiff) * 100;

      logger.debug('CPU usage', {
        category: 'performance',
        cpuPercent: Math.round(cpuPercent * 100) / 100,
        user: currentCPUUsage.user / 1000,
        system: currentCPUUsage.system / 1000
      });

      // Record in external metrics system
      if (global.metrics) {
        global.metrics.recordPerformance('cpu_usage_percent', cpuPercent);
        global.metrics.recordPerformance('cpu_user_time', currentCPUUsage.user);
        global.metrics.recordPerformance('cpu_system_time', currentCPUUsage.system);
      }

      // Check CPU warning threshold
      if (cpuPercent > this.config.cpuWarningThreshold) {
        logger.warn('High CPU usage detected', {
          category: 'performance',
          cpuPercent,
          threshold: this.config.cpuWarningThreshold
        });

        if (this.config.enableAlerts) {
          this.createAlert('warning', 'high_cpu_usage', cpuPercent, this.config.cpuWarningThreshold,
            `High CPU usage: ${Math.round(cpuPercent)}%`);
        }
      }

      // Update last values
      this.lastCPUUsage = process.cpuUsage();
      this.lastCPUTime = currentTime;

    } catch (error) {
      logger.error('CPU tracking error', { error });
    }
  }

  // Event loop lag measurement
  private measureEventLoopLag(): number {
    const start = performance.now();
    setImmediate(() => {
      const lag = performance.now() - start;
      
      if (global.metrics) {
        global.metrics.recordPerformance('event_loop_lag', lag);
      }

      if (lag > 100) { // 100ms threshold
        logger.warn('High event loop lag detected', {
          category: 'performance',
          lag
        });
      }
    });

    return 0; // Placeholder, actual measurement is async
  }

  // System metrics collection
  private collectSystemMetrics(): void {
    try {
      // Memory metrics
      this.trackMemoryUsage();

      // CPU metrics
      this.trackCPUUsage();

      // System load
      const loadAvg = os.loadavg();
      logger.debug('System load', {
        category: 'performance',
        loadAvg: {
          '1min': Math.round(loadAvg[0] * 100) / 100,
          '5min': Math.round(loadAvg[1] * 100) / 100,
          '15min': Math.round(loadAvg[2] * 100) / 100
        }
      });

      // Record in external metrics system
      if (global.metrics) {
        global.metrics.recordPerformance('system_load_1min', loadAvg[0]);
        global.metrics.recordPerformance('system_load_5min', loadAvg[1]);
        global.metrics.recordPerformance('system_load_15min', loadAvg[2]);
      }

      // Free memory
      const freeMem = os.freemem();
      const totalMem = os.totalmem();
      const memoryUsagePercent = ((totalMem - freeMem) / totalMem) * 100;

      if (global.metrics) {
        global.metrics.recordPerformance('system_memory_free', freeMem);
        global.metrics.recordPerformance('system_memory_total', totalMem);
        global.metrics.recordPerformance('system_memory_usage_percent', memoryUsagePercent);
      }

    } catch (error) {
      logger.error('System metrics collection error', { error });
    }
  }

  // Performance entry processing
  private processPerformanceEntry(entry: any): void {
    try {
      logger.debug('Performance entry', {
        category: 'performance',
        name: entry.name,
        type: entry.entryType,
        duration: entry.duration,
        startTime: entry.startTime
      });

      // Record in external metrics system
      if (global.metrics && entry.duration) {
        global.metrics.recordPerformance(`perf_${entry.entryType}`, entry.duration);
      }

    } catch (error) {
      logger.error('Performance entry processing error', { error });
    }
  }

  // GC metrics recording
  private recordGCMetrics(heapStats: any): void {
    try {
      const gcMetrics = {
        timestamp: Date.now(),
        totalHeapSize: heapStats.total_heap_size,
        totalHeapSizeExecutable: heapStats.total_heap_size_executable,
        totalPhysicalSize: heapStats.total_physical_size,
        totalAvailableSize: heapStats.total_available_size,
        usedHeapSize: heapStats.used_heap_size,
        heapSizeLimit: heapStats.heap_size_limit
      };

      this.gcMetrics.push(gcMetrics);

      // Keep only recent metrics
      if (this.gcMetrics.length > 100) {
        this.gcMetrics = this.gcMetrics.slice(-100);
      }

      logger.debug('GC metrics', {
        category: 'performance',
        gcMetrics
      });

      // Record in external metrics system
      if (global.metrics) {
        global.metrics.recordPerformance('gc_heap_used', heapStats.used_heap_size);
        global.metrics.recordPerformance('gc_heap_total', heapStats.total_heap_size);
      }

    } catch (error) {
      logger.error('GC metrics recording error', { error });
    }
  }

  // Metrics recording
  private recordMetrics(metrics: PerformanceMetrics): void {
    try {
      // Add to history
      this.metricsHistory.push(metrics);

      // Keep history within limits
      if (this.metricsHistory.length > this.config.maxMetricsHistory) {
        this.metricsHistory = this.metricsHistory.slice(-this.config.maxMetricsHistory);
      }

      // Log performance metrics
      logger.debug('Request performance', {
        category: 'performance',
        ...metrics
      });

      // Check alert thresholds
      this.checkAlertThresholds(metrics);

    } catch (error) {
      logger.error('Metrics recording error', { error });
    }
  }

  // Slow request handling
  private handleSlowRequest(metrics: PerformanceMetrics): void {
    logger.warn('Slow request detected', {
      category: 'performance',
      requestId: metrics.requestId,
      method: metrics.method,
      url: metrics.url,
      responseTime: metrics.responseTime,
      threshold: this.config.slowRequestThreshold
    });

    if (this.config.enableAlerts) {
      this.createAlert('warning', 'slow_request', metrics.responseTime, this.config.slowRequestThreshold,
        `Slow request: ${metrics.method} ${metrics.url} took ${metrics.responseTime}ms`);
    }
  }

  // Alert threshold checking
  private checkAlertThresholds(metrics: PerformanceMetrics): void {
    if (!this.config.enableAlerts) {
      return;
    }

    // Response time alert
    if (metrics.responseTime > this.config.alertThresholds.responseTime) {
      this.createAlert('critical', 'response_time', metrics.responseTime, this.config.alertThresholds.responseTime,
        `Critical response time: ${metrics.responseTime}ms`);
    }

    // Memory usage alert
    const memoryUsageMB = metrics.memoryUsage.heapUsed / 1024 / 1024;
    if (memoryUsageMB > this.config.alertThresholds.memoryUsage) {
      this.createAlert('critical', 'memory_usage', memoryUsageMB, this.config.alertThresholds.memoryUsage,
        `Critical memory usage: ${Math.round(memoryUsageMB)}MB`);
    }
  }

  // Alert creation
  private createAlert(type: 'warning' | 'critical', metric: string, value: number, threshold: number, message: string): void {
    const alert: PerformanceAlert = {
      type,
      metric,
      value,
      threshold,
      timestamp: Date.now(),
      message
    };

    this.alerts.push(alert);

    // Keep only recent alerts
    if (this.alerts.length > 100) {
      this.alerts = this.alerts.slice(-100);
    }

    // Log alert
    logger[type === 'critical' ? 'error' : 'warn']('Performance alert', {
      category: 'performance',
      alert
    });
  }

  // Utility methods
  private generateRequestId(): string {
    return Math.random().toString(36).substring(2, 15);
  }

  private sanitizeQuery(query?: string): string | undefined {
    if (!query) return undefined;
    
    // Remove sensitive data from query
    return query
      .replace(/password\s*=\s*'[^']*'/gi, "password='***'")
      .replace(/token\s*=\s*'[^']*'/gi, "token='***'")
      .substring(0, 500); // Limit length
  }

  // Public API methods
  public getMetrics(): PerformanceMetrics[] {
    return [...this.metricsHistory];
  }

  public getRecentMetrics(minutes: number = 5): PerformanceMetrics[] {
    const cutoff = Date.now() - (minutes * 60 * 1000);
    return this.metricsHistory.filter(m => m.timestamp > cutoff);
  }

  public getAlerts(): PerformanceAlert[] {
    return [...this.alerts];
  }

  public getRecentAlerts(minutes: number = 60): PerformanceAlert[] {
    const cutoff = Date.now() - (minutes * 60 * 1000);
    return this.alerts.filter(a => a.timestamp > cutoff);
  }

  public getStats(): any {
    const recentMetrics = this.getRecentMetrics(5);
    
    if (recentMetrics.length === 0) {
      return {
        enabled: this.config.enabled,
        metricsCount: this.metricsHistory.length,
        alertsCount: this.alerts.length
      };
    }

    const avgResponseTime = recentMetrics.reduce((sum, m) => sum + m.responseTime, 0) / recentMetrics.length;
    const avgMemoryUsage = recentMetrics.reduce((sum, m) => sum + m.memoryUsage.heapUsed, 0) / recentMetrics.length;
    const slowRequests = recentMetrics.filter(m => m.responseTime > this.config.slowRequestThreshold).length;

    return {
      enabled: this.config.enabled,
      metricsCount: this.metricsHistory.length,
      alertsCount: this.alerts.length,
      recentStats: {
        requestCount: recentMetrics.length,
        avgResponseTime: Math.round(avgResponseTime),
        avgMemoryUsage: Math.round(avgMemoryUsage / 1024 / 1024), // MB
        slowRequestCount: slowRequests,
        slowRequestRate: Math.round((slowRequests / recentMetrics.length) * 100)
      }
    };
  }

  public clearMetrics(): void {
    this.metricsHistory = [];
    this.alerts = [];
    logger.info('Performance metrics cleared');
  }

  public updateConfig(newConfig: Partial<PerformanceConfig>): void {
    this.config = { ...this.config, ...newConfig };
    logger.info('Performance configuration updated', { config: this.config });
  }

  public isHealthy(): boolean {
    try {
      const recentAlerts = this.getRecentAlerts(5);
      const criticalAlerts = recentAlerts.filter(a => a.type === 'critical');
      
      // Consider unhealthy if there are recent critical alerts
      return criticalAlerts.length === 0;
    } catch (error) {
      return false;
    }
  }

  // Cleanup
  public cleanup(): void {
    if (this.performanceObserver) {
      this.performanceObserver.disconnect();
    }
    
    if (this.monitoringTimer) {
      clearInterval(this.monitoringTimer);
    }
  }
}

// Create singleton instance
const performanceMonitor = new PerformanceMonitor();

export default performanceMonitor;
export { PerformanceMonitor, PerformanceConfig, PerformanceMetrics, PerformanceAlert }