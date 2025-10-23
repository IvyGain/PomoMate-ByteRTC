import { Request, Response, NextFunction } from 'express';
import { performance } from 'perf_hooks';
import { v4 as uuidv4 } from 'uuid';
import logger, { LogCategory } from '../utils/logger';
import metrics, { MetricCategory } from '../utils/metrics';

// Extended Request interface for monitoring
export interface MonitoredRequest extends Request {
  startTime?: number;
  requestId?: string;
  userId?: string;
  sessionId?: string;
  monitoringData?: {
    startTime: number;
    requestId: string;
    userId?: string;
    sessionId?: string;
    endpoint: string;
    method: string;
    ip: string;
    userAgent?: string;
    contentLength?: number;
    queryParams: any;
    routeParams: any;
  };
}

// Monitoring configuration
export interface MonitoringConfig {
  enableRequestLogging: boolean;
  enableMetrics: boolean;
  enablePerformanceTracking: boolean;
  enableSecurityMonitoring: boolean;
  enableBusinessMetrics: boolean;
  slowRequestThreshold: number; // milliseconds
  errorThreshold: number; // percentage
  excludePaths: string[];
  sensitiveHeaders: string[];
  maxRequestBodySize: number; // bytes
}

// Default monitoring configuration
const defaultConfig: MonitoringConfig = {
  enableRequestLogging: true,
  enableMetrics: true,
  enablePerformanceTracking: true,
  enableSecurityMonitoring: true,
  enableBusinessMetrics: true,
  slowRequestThreshold: 1000, // 1 second
  errorThreshold: 5, // 5%
  excludePaths: ['/health', '/metrics', '/favicon.ico'],
  sensitiveHeaders: ['authorization', 'cookie', 'x-api-key', 'x-auth-token'],
  maxRequestBodySize: 1024 * 1024 // 1MB
};

class MonitoringMiddleware {
  private config: MonitoringConfig;
  private requestCounts: Map<string, number> = new Map();
  private errorCounts: Map<string, number> = new Map();
  private responseTimes: Map<string, number[]> = new Map();
  private securityEvents: Map<string, number> = new Map();

  constructor(config: Partial<MonitoringConfig> = {}) {
    this.config = { ...defaultConfig, ...config };
    this.startPeriodicTasks();
  }

  // Main monitoring middleware
  public middleware() {
    return (req: MonitoredRequest, res: Response, next: NextFunction) => {
      // Skip monitoring for excluded paths
      if (this.shouldSkipPath(req.path)) {
        return next();
      }

      // Initialize monitoring data
      this.initializeRequest(req);

      // Set up response monitoring
      this.setupResponseMonitoring(req, res);

      // Security monitoring
      if (this.config.enableSecurityMonitoring) {
        this.performSecurityChecks(req, res);
      }

      // Performance monitoring
      if (this.config.enablePerformanceTracking) {
        this.trackPerformance(req, res);
      }

      next();
    };
  }

  // Request initialization
  private initializeRequest(req: MonitoredRequest): void {
    const startTime = performance.now();
    const requestId = req.headers['x-request-id'] as string || uuidv4();
    const userId = this.extractUserId(req);
    const sessionId = this.extractSessionId(req);

    req.startTime = startTime;
    req.requestId = requestId;
    req.userId = userId;
    req.sessionId = sessionId;

    req.monitoringData = {
      startTime,
      requestId,
      userId,
      sessionId,
      endpoint: req.originalUrl,
      method: req.method,
      ip: this.getClientIP(req),
      userAgent: req.get('User-Agent'),
      contentLength: parseInt(req.get('content-length') || '0'),
      queryParams: req.query,
      routeParams: req.params
    };

    // Set request ID header for tracing
    req.headers['x-request-id'] = requestId;

    // Log request start
    if (this.config.enableRequestLogging) {
      logger.http(`Request started: ${req.method} ${req.originalUrl}`, {
        requestId,
        userId,
        sessionId,
        ip: req.monitoringData.ip,
        userAgent: req.monitoringData.userAgent,
        category: LogCategory.API,
        metadata: {
          queryParams: req.query,
          routeParams: req.params,
          contentLength: req.monitoringData.contentLength
        }
      });
    }
  }

  // Response monitoring setup
  private setupResponseMonitoring(req: MonitoredRequest, res: Response): void {
    const originalSend = res.send;
    const originalJson = res.json;
    const originalEnd = res.end;

    // Override response methods to capture response data
    res.send = function(body: any) {
      res.locals.responseBody = body;
      return originalSend.call(this, body);
    };

    res.json = function(obj: any) {
      res.locals.responseBody = obj;
      return originalJson.call(this, obj);
    };

    res.end = function(chunk?: any, encoding?: any) {
      if (chunk && !res.locals.responseBody) {
        res.locals.responseBody = chunk;
      }
      return originalEnd.call(this, chunk, encoding);
    };

    // Monitor response finish
    res.on('finish', () => {
      this.handleResponseFinish(req, res);
    });

    // Monitor response close (client disconnect)
    res.on('close', () => {
      if (!res.headersSent) {
        this.handleResponseClose(req, res);
      }
    });
  }

  // Handle response completion
  private handleResponseFinish(req: MonitoredRequest, res: Response): void {
    if (!req.monitoringData) return;

    const responseTime = performance.now() - req.monitoringData.startTime;
    const statusCode = res.statusCode;
    const endpoint = req.route?.path || req.path;

    // Update metrics
    if (this.config.enableMetrics) {
      metrics.recordHttpRequest(req, res, responseTime);
    }

    // Log response
    if (this.config.enableRequestLogging) {
      const logLevel = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';
      
      logger[logLevel](`Request completed: ${req.method} ${req.originalUrl} ${statusCode} ${responseTime.toFixed(2)}ms`, {
        requestId: req.requestId,
        userId: req.userId,
        sessionId: req.sessionId,
        ip: req.monitoringData.ip,
        userAgent: req.monitoringData.userAgent,
        statusCode,
        responseTime,
        category: LogCategory.API,
        metadata: {
          endpoint,
          queryParams: req.query,
          routeParams: req.params,
          responseSize: res.get('content-length'),
          responseBody: this.sanitizeResponseBody(res.locals.responseBody)
        }
      });
    }

    // Track request statistics
    this.updateRequestStatistics(endpoint, statusCode, responseTime);

    // Performance alerts
    if (this.config.enablePerformanceTracking && responseTime > this.config.slowRequestThreshold) {
      this.handleSlowRequest(req, res, responseTime);
    }

    // Error tracking
    if (statusCode >= 400) {
      this.handleErrorResponse(req, res);
    }

    // Business metrics
    if (this.config.enableBusinessMetrics) {
      this.updateBusinessMetrics(req, res);
    }
  }

  // Handle response close (client disconnect)
  private handleResponseClose(req: MonitoredRequest, res: Response): void {
    if (!req.monitoringData) return;

    const responseTime = performance.now() - req.monitoringData.startTime;

    logger.warn(`Request closed by client: ${req.method} ${req.originalUrl} after ${responseTime.toFixed(2)}ms`, {
      requestId: req.requestId,
      userId: req.userId,
      sessionId: req.sessionId,
      ip: req.monitoringData.ip,
      category: LogCategory.API,
      metadata: {
        responseTime,
        reason: 'client_disconnect'
      }
    });

    // Track client disconnects
    metrics.incrementCounter('http_requests_disconnected_total', 1, {
      method: req.method,
      endpoint: req.route?.path || req.path
    });
  }

  // Security monitoring
  private performSecurityChecks(req: MonitoredRequest, res: Response): void {
    const ip = req.monitoringData?.ip;
    if (!ip) return;

    // Rate limiting check
    this.checkRateLimit(ip, req);

    // Suspicious patterns
    this.checkSuspiciousPatterns(req);

    // Large request body
    if (req.monitoringData?.contentLength && req.monitoringData.contentLength > this.config.maxRequestBodySize) {
      this.logSecurityEvent('large_request_body', 'medium', req, {
        contentLength: req.monitoringData.contentLength,
        maxAllowed: this.config.maxRequestBodySize
      });
    }

    // SQL injection patterns
    this.checkSQLInjection(req);

    // XSS patterns
    this.checkXSS(req);

    // Path traversal
    this.checkPathTraversal(req);
  }

  // Performance tracking
  private trackPerformance(req: MonitoredRequest, res: Response): void {
    // Memory usage before request
    const memBefore = process.memoryUsage();

    res.on('finish', () => {
      if (!req.monitoringData) return;

      const memAfter = process.memoryUsage();
      const responseTime = performance.now() - req.monitoringData.startTime;

      // Track memory delta
      const memoryDelta = {
        heapUsed: memAfter.heapUsed - memBefore.heapUsed,
        heapTotal: memAfter.heapTotal - memBefore.heapTotal,
        rss: memAfter.rss - memBefore.rss
      };

      // Log performance data
      logger.debug(`Performance data for ${req.method} ${req.originalUrl}`, {
        requestId: req.requestId,
        category: LogCategory.PERFORMANCE,
        metadata: {
          responseTime,
          memoryDelta,
          memoryBefore: memBefore,
          memoryAfter: memAfter
        }
      });

      // Update performance metrics
      metrics.observeHistogram('request_memory_usage_bytes', memoryDelta.heapUsed, {
        method: req.method,
        endpoint: req.route?.path || req.path
      });
    });
  }

  // Update request statistics
  private updateRequestStatistics(endpoint: string, statusCode: number, responseTime: number): void {
    // Request counts
    const requestKey = `${endpoint}:requests`;
    this.requestCounts.set(requestKey, (this.requestCounts.get(requestKey) || 0) + 1);

    // Error counts
    if (statusCode >= 400) {
      const errorKey = `${endpoint}:errors`;
      this.errorCounts.set(errorKey, (this.errorCounts.get(errorKey) || 0) + 1);
    }

    // Response times
    const timeKey = `${endpoint}:times`;
    if (!this.responseTimes.has(timeKey)) {
      this.responseTimes.set(timeKey, []);
    }
    const times = this.responseTimes.get(timeKey)!;
    times.push(responseTime);

    // Keep only last 100 response times for memory efficiency
    if (times.length > 100) {
      times.splice(0, times.length - 100);
    }
  }

  // Handle slow requests
  private handleSlowRequest(req: MonitoredRequest, res: Response, responseTime: number): void {
    logger.warn(`Slow request detected: ${req.method} ${req.originalUrl} took ${responseTime.toFixed(2)}ms`, {
      requestId: req.requestId,
      userId: req.userId,
      category: LogCategory.PERFORMANCE,
      metadata: {
        responseTime,
        threshold: this.config.slowRequestThreshold,
        statusCode: res.statusCode,
        endpoint: req.route?.path || req.path
      }
    });

    metrics.incrementCounter('http_requests_slow_total', 1, {
      method: req.method,
      endpoint: req.route?.path || req.path
    });
  }

  // Handle error responses
  private handleErrorResponse(req: MonitoredRequest, res: Response): void {
    const statusCode = res.statusCode;
    const severity = statusCode >= 500 ? 'high' : 'medium';

    logger.error(`HTTP error response: ${statusCode} for ${req.method} ${req.originalUrl}`, {
      requestId: req.requestId,
      userId: req.userId,
      category: LogCategory.API,
      metadata: {
        statusCode,
        endpoint: req.route?.path || req.path,
        responseBody: this.sanitizeResponseBody(res.locals.responseBody)
      }
    });

    // Log as security event for 4xx errors
    if (statusCode >= 400 && statusCode < 500) {
      this.logSecurityEvent(`http_${statusCode}`, severity, req, {
        statusCode,
        endpoint: req.route?.path || req.path
      });
    }
  }

  // Update business metrics
  private updateBusinessMetrics(req: MonitoredRequest, res: Response): void {
    const endpoint = req.route?.path || req.path;
    const method = req.method;
    const statusCode = res.statusCode;

    // Track API usage patterns
    if (statusCode < 400) {
      // Successful requests by endpoint
      metrics.incrementCounter('business_api_usage_total', 1, {
        endpoint,
        method,
        status: 'success'
      });

      // Track specific business events
      if (endpoint.includes('/auth/login') && method === 'POST') {
        metrics.incrementCounter('business_user_logins_total');
      } else if (endpoint.includes('/tasks') && method === 'POST') {
        metrics.incrementCounter('business_tasks_created_total');
      } else if (endpoint.includes('/pomodoro') && method === 'POST') {
        metrics.incrementCounter('business_pomodoros_started_total');
      } else if (endpoint.includes('/rooms') && method === 'POST') {
        metrics.incrementCounter('business_rooms_created_total');
      }
    }
  }

  // Security event logging
  private logSecurityEvent(event: string, severity: 'low' | 'medium' | 'high' | 'critical', req: MonitoredRequest, metadata?: any): void {
    logger.logSecurity(event, severity, {
      requestId: req.requestId,
      userId: req.userId,
      ip: req.monitoringData?.ip,
      userAgent: req.monitoringData?.userAgent,
      metadata: {
        endpoint: req.originalUrl,
        method: req.method,
        ...metadata
      }
    });

    // Track security events
    const eventKey = `security:${event}`;
    this.securityEvents.set(eventKey, (this.securityEvents.get(eventKey) || 0) + 1);

    metrics.incrementCounter('security_events_total', 1, {
      event,
      severity,
      ip: req.monitoringData?.ip || 'unknown'
    });
  }

  // Rate limiting check
  private checkRateLimit(ip: string, req: MonitoredRequest): void {
    // This is a simple implementation - in production, use Redis or similar
    const key = `rate_limit:${ip}`;
    const current = this.requestCounts.get(key) || 0;
    
    if (current > 100) { // 100 requests per minute threshold
      this.logSecurityEvent('rate_limit_exceeded', 'medium', req, {
        ip,
        requestCount: current,
        threshold: 100
      });
    }
  }

  // Check for suspicious patterns
  private checkSuspiciousPatterns(req: MonitoredRequest): void {
    const url = req.originalUrl.toLowerCase();
    const userAgent = req.get('User-Agent')?.toLowerCase() || '';

    // Common attack patterns
    const suspiciousPatterns = [
      /\.\.\//,  // Path traversal
      /<script/i, // XSS
      /union.*select/i, // SQL injection
      /exec\s*\(/i, // Command injection
      /eval\s*\(/i, // Code injection
    ];

    suspiciousPatterns.forEach((pattern, index) => {
      if (pattern.test(url) || pattern.test(userAgent)) {
        this.logSecurityEvent(`suspicious_pattern_${index}`, 'medium', req, {
          pattern: pattern.toString(),
          url,
          userAgent
        });
      }
    });
  }

  // SQL injection detection
  private checkSQLInjection(req: MonitoredRequest): void {
    const queryString = JSON.stringify(req.query).toLowerCase();
    const bodyString = JSON.stringify(req.body || {}).toLowerCase();
    
    const sqlPatterns = [
      /union.*select/i,
      /drop.*table/i,
      /insert.*into/i,
      /delete.*from/i,
      /update.*set/i,
      /exec\s*\(/i,
      /sp_executesql/i
    ];

    sqlPatterns.forEach(pattern => {
      if (pattern.test(queryString) || pattern.test(bodyString)) {
        this.logSecurityEvent('sql_injection_attempt', 'high', req, {
          pattern: pattern.toString(),
          query: req.query,
          body: this.sanitizeRequestBody(req.body)
        });
      }
    });
  }

  // XSS detection
  private checkXSS(req: MonitoredRequest): void {
    const queryString = JSON.stringify(req.query).toLowerCase();
    const bodyString = JSON.stringify(req.body || {}).toLowerCase();
    
    const xssPatterns = [
      /<script/i,
      /javascript:/i,
      /on\w+\s*=/i,
      /<iframe/i,
      /<object/i,
      /<embed/i
    ];

    xssPatterns.forEach(pattern => {
      if (pattern.test(queryString) || pattern.test(bodyString)) {
        this.logSecurityEvent('xss_attempt', 'high', req, {
          pattern: pattern.toString(),
          query: req.query,
          body: this.sanitizeRequestBody(req.body)
        });
      }
    });
  }

  // Path traversal detection
  private checkPathTraversal(req: MonitoredRequest): void {
    const url = req.originalUrl;
    
    if (url.includes('../') || url.includes('..\\') || url.includes('%2e%2e')) {
      this.logSecurityEvent('path_traversal_attempt', 'high', req, {
        url,
        decodedUrl: decodeURIComponent(url)
      });
    }
  }

  // Utility methods
  private shouldSkipPath(path: string): boolean {
    return this.config.excludePaths.some(excludePath => path.startsWith(excludePath));
  }

  private extractUserId(req: Request): string | undefined {
    // Extract user ID from JWT token, session, or headers
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        // This would decode JWT token to extract user ID
        // For now, return undefined
        return undefined;
      } catch (error) {
        return undefined;
      }
    }
    return undefined;
  }

  private extractSessionId(req: Request): string | undefined {
    // Extract session ID from cookies or headers
    return req.headers['x-session-id'] as string || req.sessionID;
  }

  private getClientIP(req: Request): string {
    return (req.headers['x-forwarded-for'] as string)?.split(',')[0] ||
           req.headers['x-real-ip'] as string ||
           req.connection.remoteAddress ||
           req.socket.remoteAddress ||
           'unknown';
  }

  private sanitizeResponseBody(body: any): any {
    if (!body) return body;
    
    // Remove sensitive data from response body
    if (typeof body === 'object') {
      const sanitized = { ...body };
      delete sanitized.password;
      delete sanitized.token;
      delete sanitized.secret;
      delete sanitized.apiKey;
      return sanitized;
    }
    
    return body;
  }

  private sanitizeRequestBody(body: any): any {
    if (!body) return body;
    
    // Remove sensitive data from request body
    if (typeof body === 'object') {
      const sanitized = { ...body };
      if (sanitized.password) sanitized.password = '[REDACTED]';
      if (sanitized.token) sanitized.token = '[REDACTED]';
      if (sanitized.secret) sanitized.secret = '[REDACTED]';
      if (sanitized.apiKey) sanitized.apiKey = '[REDACTED]';
      return sanitized;
    }
    
    return body;
  }

  // Periodic tasks
  private startPeriodicTasks(): void {
    // Clean up old statistics every hour
    setInterval(() => {
      this.cleanupStatistics();
    }, 60 * 60 * 1000);

    // Generate alerts every 5 minutes
    setInterval(() => {
      this.generateAlerts();
    }, 5 * 60 * 1000);
  }

  private cleanupStatistics(): void {
    // Keep only recent statistics
    const cutoffTime = Date.now() - (24 * 60 * 60 * 1000); // 24 hours
    
    // This is a simplified cleanup - in production, you'd want more sophisticated cleanup
    if (this.requestCounts.size > 1000) {
      this.requestCounts.clear();
    }
    if (this.errorCounts.size > 1000) {
      this.errorCounts.clear();
    }
    if (this.responseTimes.size > 1000) {
      this.responseTimes.clear();
    }
    if (this.securityEvents.size > 1000) {
      this.securityEvents.clear();
    }
  }

  private generateAlerts(): void {
    // Check error rates
    this.requestCounts.forEach((requestCount, key) => {
      if (key.endsWith(':requests')) {
        const endpoint = key.replace(':requests', '');
        const errorKey = `${endpoint}:errors`;
        const errorCount = this.errorCounts.get(errorKey) || 0;
        const errorRate = (errorCount / requestCount) * 100;

        if (errorRate > this.config.errorThreshold) {
          logger.warn(`High error rate detected for ${endpoint}: ${errorRate.toFixed(2)}%`, {
            category: LogCategory.SYSTEM,
            metadata: {
              endpoint,
              errorRate,
              errorCount,
              requestCount,
              threshold: this.config.errorThreshold
            }
          });

          metrics.setGauge('http_error_rate_percent', errorRate, { endpoint });
        }
      }
    });

    // Check response times
    this.responseTimes.forEach((times, key) => {
      if (times.length > 0) {
        const endpoint = key.replace(':times', '');
        const avgResponseTime = times.reduce((a, b) => a + b, 0) / times.length;
        const p95ResponseTime = times.sort((a, b) => a - b)[Math.floor(times.length * 0.95)];

        if (avgResponseTime > this.config.slowRequestThreshold) {
          logger.warn(`High average response time for ${endpoint}: ${avgResponseTime.toFixed(2)}ms`, {
            category: LogCategory.PERFORMANCE,
            metadata: {
              endpoint,
              avgResponseTime,
              p95ResponseTime,
              threshold: this.config.slowRequestThreshold
            }
          });

          metrics.setGauge('http_response_time_avg_ms', avgResponseTime, { endpoint });
          metrics.setGauge('http_response_time_p95_ms', p95ResponseTime, { endpoint });
        }
      }
    });
  }

  // Public methods for statistics
  public getStatistics(): any {
    return {
      requestCounts: Object.fromEntries(this.requestCounts),
      errorCounts: Object.fromEntries(this.errorCounts),
      responseTimes: Object.fromEntries(
        Array.from(this.responseTimes.entries()).map(([key, times]) => [
          key,
          {
            count: times.length,
            avg: times.reduce((a, b) => a + b, 0) / times.length,
            min: Math.min(...times),
            max: Math.max(...times),
            p95: times.sort((a, b) => a - b)[Math.floor(times.length * 0.95)]
          }
        ])
      ),
      securityEvents: Object.fromEntries(this.securityEvents)
    };
  }

  public getConfig(): MonitoringConfig {
    return { ...this.config };
  }

  public updateConfig(newConfig: Partial<MonitoringConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  // Health check
  public healthCheck(): { status: string; details: any } {
    return {
      status: 'healthy',
      details: {
        config: this.config,
        statistics: {
          totalRequests: Array.from(this.requestCounts.values()).reduce((a, b) => a + b, 0),
          totalErrors: Array.from(this.errorCounts.values()).reduce((a, b) => a + b, 0),
          totalSecurityEvents: Array.from(this.securityEvents.values()).reduce((a, b) => a + b, 0),
          trackedEndpoints: this.requestCounts.size
        }
      }
    };
  }
}

// Create singleton instance
const monitoring = new MonitoringMiddleware();

// Export monitoring instance and types
export { monitoring, MonitoringMiddleware, MonitoringConfig, MonitoredRequest };
export default monitoring;