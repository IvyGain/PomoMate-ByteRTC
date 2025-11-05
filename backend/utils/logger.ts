import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import path from 'path';
import fs from 'fs';
import { Request, Response } from 'express';

// Log levels
export enum LogLevel {
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  HTTP = 'http',
  VERBOSE = 'verbose',
  DEBUG = 'debug',
  SILLY = 'silly'
}

// Log categories
export enum LogCategory {
  SYSTEM = 'system',
  AUTH = 'auth',
  API = 'api',
  DATABASE = 'database',
  REDIS = 'redis',
  WEBSOCKET = 'websocket',
  BYTERTC = 'bytertc',
  SECURITY = 'security',
  PERFORMANCE = 'performance',
  BUSINESS = 'business'
}

// Log context interface
export interface LogContext {
  userId?: string;
  sessionId?: string;
  requestId?: string;
  ip?: string;
  userAgent?: string;
  method?: string;
  url?: string;
  statusCode?: number;
  responseTime?: number;
  category?: LogCategory;
  metadata?: Record<string, any>;
  error?: any;
  cacheKey?: string;
}

// Logger configuration
interface LoggerConfig {
  level: string;
  format: winston.Logform.Format;
  transports: winston.transport[];
  exitOnError: boolean;
  silent: boolean;
}

class Logger {
  private logger: winston.Logger;
  private logDir: string;
  private isProduction: boolean;
  private isDevelopment: boolean;
  private isTest: boolean;

  constructor() {
    this.logDir = path.join(process.cwd(), 'logs');
    this.isProduction = process.env.NODE_ENV === 'production';
    this.isDevelopment = process.env.NODE_ENV === 'development';
    this.isTest = process.env.NODE_ENV === 'test';

    this.ensureLogDirectory();
    this.logger = this.createLogger();
  }

  private ensureLogDirectory(): void {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  private createLogger(): winston.Logger {
    const config: LoggerConfig = {
      level: this.getLogLevel(),
      format: this.createFormat(),
      transports: this.createTransports(),
      exitOnError: false,
      silent: this.isTest
    };

    return winston.createLogger(config);
  }

  private getLogLevel(): string {
    if (this.isTest) return 'error';
    if (this.isDevelopment) return 'debug';
    return process.env.LOG_LEVEL || 'info';
  }

  private createFormat(): winston.Logform.Format {
    const baseFormat = winston.format.combine(
      winston.format.timestamp({
        format: 'YYYY-MM-DD HH:mm:ss.SSS'
      }),
      winston.format.errors({ stack: true }),
      winston.format.metadata({
        fillExcept: ['message', 'level', 'timestamp', 'label']
      })
    );

    if (this.isDevelopment) {
      return winston.format.combine(
        baseFormat,
        winston.format.colorize({ all: true }),
        winston.format.printf(this.developmentFormatter)
      );
    }

    return winston.format.combine(
      baseFormat,
      winston.format.json()
    );
  }

  private developmentFormatter = (info: winston.Logform.TransformableInfo): string => {
    const { timestamp, level, message, metadata } = info;
    const metaStr = Object.keys(metadata).length ? JSON.stringify(metadata, null, 2) : '';
    return `${timestamp} [${level}]: ${message} ${metaStr}`;
  };

  private createTransports(): winston.transport[] {
    const transports: winston.transport[] = [];

    // Console transport
    if (!this.isTest) {
      transports.push(
        new winston.transports.Console({
          handleExceptions: true,
          handleRejections: true
        })
      );
    }

    // File transports for production and development
    if (!this.isTest) {
      // Combined log file
      transports.push(
        new DailyRotateFile({
          filename: path.join(this.logDir, 'combined-%DATE%.log'),
          datePattern: 'YYYY-MM-DD',
          maxSize: '20m',
          maxFiles: '14d',
          handleExceptions: true,
          handleRejections: true,
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.json()
          )
        })
      );

      // Error log file
      transports.push(
        new DailyRotateFile({
          filename: path.join(this.logDir, 'error-%DATE%.log'),
          datePattern: 'YYYY-MM-DD',
          level: 'error',
          maxSize: '20m',
          maxFiles: '30d',
          handleExceptions: true,
          handleRejections: true,
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.json()
          )
        })
      );

      // HTTP access log file
      transports.push(
        new DailyRotateFile({
          filename: path.join(this.logDir, 'access-%DATE%.log'),
          datePattern: 'YYYY-MM-DD',
          level: 'http',
          maxSize: '20m',
          maxFiles: '7d',
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.json()
          )
        })
      );

      // Security log file
      transports.push(
        new DailyRotateFile({
          filename: path.join(this.logDir, 'security-%DATE%.log'),
          datePattern: 'YYYY-MM-DD',
          maxSize: '20m',
          maxFiles: '30d',
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.json()
          )
        })
      );

      // Performance log file
      transports.push(
        new DailyRotateFile({
          filename: path.join(this.logDir, 'performance-%DATE%.log'),
          datePattern: 'YYYY-MM-DD',
          maxSize: '20m',
          maxFiles: '7d',
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.json()
          )
        })
      );
    }

    return transports;
  }

  // Core logging methods
  public error(message: string, context?: LogContext): void {
    this.log(LogLevel.ERROR, message, context);
  }

  public warn(message: string, context?: LogContext): void {
    this.log(LogLevel.WARN, message, context);
  }

  public info(message: string, context?: LogContext): void {
    this.log(LogLevel.INFO, message, context);
  }

  public http(message: string, context?: LogContext): void {
    this.log(LogLevel.HTTP, message, context);
  }

  public debug(message: string, context?: LogContext): void {
    this.log(LogLevel.DEBUG, message, context);
  }

  public verbose(message: string, context?: LogContext): void {
    this.log(LogLevel.VERBOSE, message, context);
  }

  private log(level: LogLevel, message: string, context?: LogContext): void {
    const logEntry = {
      level,
      message,
      ...context
    };

    this.logger.log(logEntry);
  }

  // Specialized logging methods
  public logRequest(req: Request, res: Response, responseTime: number): void {
    const context: LogContext = {
      requestId: req.headers['x-request-id'] as string,
      method: req.method,
      url: req.originalUrl,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      statusCode: res.statusCode,
      responseTime,
      category: LogCategory.API,
      metadata: {
        query: req.query,
        params: req.params,
        contentLength: res.get('content-length')
      }
    };

    const message = `${req.method} ${req.originalUrl} ${res.statusCode} ${responseTime}ms`;
    this.http(message, context);
  }

  public logAuth(action: string, userId?: string, success: boolean = true, context?: Partial<LogContext>): void {
    const logContext: LogContext = {
      userId,
      category: LogCategory.AUTH,
      metadata: {
        action,
        success,
        ...context?.metadata
      },
      ...context
    };

    const message = `Auth ${action}: ${success ? 'SUCCESS' : 'FAILED'}${userId ? ` for user ${userId}` : ''}`;
    
    if (success) {
      this.info(message, logContext);
    } else {
      this.warn(message, logContext);
    }
  }

  public logSecurity(event: string, severity: 'low' | 'medium' | 'high' | 'critical', context?: LogContext): void {
    const logContext: LogContext = {
      category: LogCategory.SECURITY,
      metadata: {
        event,
        severity,
        ...context?.metadata
      },
      ...context
    };

    const message = `Security Event [${severity.toUpperCase()}]: ${event}`;
    
    if (severity === 'critical' || severity === 'high') {
      this.error(message, logContext);
    } else if (severity === 'medium') {
      this.warn(message, logContext);
    } else {
      this.info(message, logContext);
    }
  }

  public logDatabase(operation: string, table: string, duration: number, success: boolean = true, context?: Partial<LogContext>): void {
    const logContext: LogContext = {
      category: LogCategory.DATABASE,
      metadata: {
        operation,
        table,
        duration,
        success,
        ...context?.metadata
      },
      ...context
    };

    const message = `DB ${operation} on ${table}: ${success ? 'SUCCESS' : 'FAILED'} (${duration}ms)`;
    
    if (success) {
      this.debug(message, logContext);
    } else {
      this.error(message, logContext);
    }
  }

  public logPerformance(metric: string, value: number, unit: string, context?: LogContext): void {
    const logContext: LogContext = {
      category: LogCategory.PERFORMANCE,
      metadata: {
        metric,
        value,
        unit,
        ...context?.metadata
      },
      ...context
    };

    const message = `Performance: ${metric} = ${value}${unit}`;
    this.info(message, logContext);
  }

  public logWebSocket(event: string, roomId?: string, userId?: string, context?: Partial<LogContext>): void {
    const logContext: LogContext = {
      userId,
      category: LogCategory.WEBSOCKET,
      metadata: {
        event,
        roomId,
        ...context?.metadata
      },
      ...context
    };

    const message = `WebSocket ${event}${roomId ? ` in room ${roomId}` : ''}${userId ? ` by user ${userId}` : ''}`;
    this.debug(message, logContext);
  }

  public logByteRTC(event: string, roomId: string, userId?: string, context?: Partial<LogContext>): void {
    const logContext: LogContext = {
      userId,
      category: LogCategory.BYTERTC,
      metadata: {
        event,
        roomId,
        ...context?.metadata
      },
      ...context
    };

    const message = `ByteRTC ${event} in room ${roomId}${userId ? ` by user ${userId}` : ''}`;
    this.info(message, logContext);
  }

  public logBusiness(event: string, entityType: string, entityId: string, context?: LogContext): void {
    const logContext: LogContext = {
      category: LogCategory.BUSINESS,
      metadata: {
        event,
        entityType,
        entityId,
        ...context?.metadata
      },
      ...context
    };

    const message = `Business Event: ${event} for ${entityType} ${entityId}`;
    this.info(message, logContext);
  }

  // Error logging with stack trace
  public logError(error: Error, context?: LogContext): void {
    const logContext: LogContext = {
      category: LogCategory.SYSTEM,
      metadata: {
        name: error.name,
        stack: error.stack,
        ...context?.metadata
      },
      ...context
    };

    this.error(error.message, logContext);
  }

  // Structured query logging
  public logQuery(query: string, params: any[], duration: number, context?: LogContext): void {
    const logContext: LogContext = {
      category: LogCategory.DATABASE,
      metadata: {
        query: this.sanitizeQuery(query),
        paramCount: params.length,
        duration,
        ...context?.metadata
      },
      ...context
    };

    const message = `Query executed in ${duration}ms`;
    this.debug(message, logContext);
  }

  private sanitizeQuery(query: string): string {
    // Remove sensitive data from queries
    return query
      .replace(/password\s*=\s*'[^']*'/gi, "password = '[REDACTED]'")
      .replace(/token\s*=\s*'[^']*'/gi, "token = '[REDACTED]'")
      .replace(/secret\s*=\s*'[^']*'/gi, "secret = '[REDACTED]'");
  }

  // Log aggregation and metrics
  public getLogStats(): Promise<any> {
    return new Promise((resolve) => {
      // This would typically query log files or a log aggregation service
      // For now, return basic stats
      resolve({
        totalLogs: 0,
        errorCount: 0,
        warnCount: 0,
        infoCount: 0,
        lastError: null,
        logFiles: fs.readdirSync(this.logDir).filter(file => file.endsWith('.log'))
      });
    });
  }

  // Log rotation and cleanup
  public cleanupOldLogs(daysToKeep: number = 30): void {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

    try {
      const files = fs.readdirSync(this.logDir);
      
      files.forEach(file => {
        const filePath = path.join(this.logDir, file);
        const stats = fs.statSync(filePath);
        
        if (stats.mtime < cutoffDate) {
          fs.unlinkSync(filePath);
          this.info(`Cleaned up old log file: ${file}`);
        }
      });
    } catch (error) {
      this.error('Failed to cleanup old logs', { metadata: { error: error.message } });
    }
  }

  // Health check for logger
  public healthCheck(): { status: string; details: any } {
    try {
      const logDirExists = fs.existsSync(this.logDir);
      const canWrite = fs.accessSync(this.logDir, fs.constants.W_OK) === undefined;
      
      return {
        status: logDirExists && canWrite ? 'healthy' : 'unhealthy',
        details: {
          logDirectory: this.logDir,
          logDirExists,
          canWrite,
          logLevel: this.getLogLevel(),
          transports: this.logger.transports.length
        }
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        details: {
          error: error.message
        }
      };
    }
  }

  // Get Winston logger instance for advanced usage
  public getWinstonLogger(): winston.Logger {
    return this.logger;
  }
}

// Create singleton instance
const logger = new Logger();

// Export logger instance and types
export { logger, Logger, LogContext };
export default logger;