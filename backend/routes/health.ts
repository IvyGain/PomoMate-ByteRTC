import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import Redis from 'ioredis';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import process from 'process';
import logger from '../utils/logger';
import metrics from '../utils/metrics';
import performanceMonitor from '../utils/performance';
import cacheMiddleware from '../middleware/cache';

const router = Router();

// Health check configuration
interface HealthConfig {
  enableDetailedChecks: boolean;
  enableDatabaseCheck: boolean;
  enableRedisCheck: boolean;
  enableFileSystemCheck: boolean;
  enableExternalServiceCheck: boolean;
  databaseTimeout: number;
  redisTimeout: number;
  externalServiceTimeout: number;
  criticalServices: string[];
  warningThresholds: {
    memoryUsage: number;
    cpuUsage: number;
    diskUsage: number;
    responseTime: number;
  };
}

// Health status interface
interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  version: string;
  environment: string;
  checks: {
    [key: string]: {
      status: 'pass' | 'warn' | 'fail';
      message?: string;
      responseTime?: number;
      details?: any;
    };
  };
  system: {
    memory: {
      used: number;
      total: number;
      percentage: number;
    };
    cpu: {
      usage: number;
      loadAverage: number[];
    };
    disk: {
      used: number;
      total: number;
      percentage: number;
    };
  };
  services: {
    [key: string]: {
      status: 'available' | 'degraded' | 'unavailable';
      responseTime?: number;
      lastCheck: string;
      error?: string;
    };
  };
}

class HealthChecker {
  private config: HealthConfig;
  private dbPool: Pool | null = null;
  private redis: Redis | null = null;
  private lastHealthCheck: HealthStatus | null = null;
  private healthCheckInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.config = this.getConfig();
    this.initializeConnections();
    this.startPeriodicHealthChecks();
  }

  private getConfig(): HealthConfig {
    return {
      enableDetailedChecks: process.env.HEALTH_DETAILED !== 'false',
      enableDatabaseCheck: process.env.HEALTH_DATABASE !== 'false',
      enableRedisCheck: process.env.HEALTH_REDIS !== 'false',
      enableFileSystemCheck: process.env.HEALTH_FILESYSTEM !== 'false',
      enableExternalServiceCheck: process.env.HEALTH_EXTERNAL === 'true',
      databaseTimeout: parseInt(process.env.HEALTH_DB_TIMEOUT || '5000'),
      redisTimeout: parseInt(process.env.HEALTH_REDIS_TIMEOUT || '3000'),
      externalServiceTimeout: parseInt(process.env.HEALTH_EXTERNAL_TIMEOUT || '10000'),
      criticalServices: (process.env.HEALTH_CRITICAL_SERVICES || 'database,redis').split(','),
      warningThresholds: {
        memoryUsage: parseInt(process.env.HEALTH_MEMORY_WARNING || '80'), // 80%
        cpuUsage: parseInt(process.env.HEALTH_CPU_WARNING || '80'), // 80%
        diskUsage: parseInt(process.env.HEALTH_DISK_WARNING || '85'), // 85%
        responseTime: parseInt(process.env.HEALTH_RESPONSE_WARNING || '1000') // 1 second
      }
    };
  }

  private async initializeConnections(): Promise<void> {
    try {
      // Initialize database connection
      if (this.config.enableDatabaseCheck) {
        this.dbPool = new Pool({
          connectionString: process.env.DATABASE_URL,
          max: 1, // Only one connection for health checks
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: this.config.databaseTimeout
        });
      }

      // Initialize Redis connection
      if (this.config.enableRedisCheck) {
        this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
          connectTimeout: this.config.redisTimeout,
          lazyConnect: true,
          maxRetriesPerRequest: 1
        });
      }

    } catch (error) {
      logger.error('Failed to initialize health check connections', { error });
    }
  }

  private startPeriodicHealthChecks(): void {
    // Run health check every 30 seconds
    this.healthCheckInterval = setInterval(async () => {
      try {
        this.lastHealthCheck = await this.performHealthCheck();
      } catch (error) {
        logger.error('Periodic health check failed', { error });
      }
    }, 30000);
  }

  public async performHealthCheck(): Promise<HealthStatus> {
    const startTime = Date.now();
    
    const healthStatus: HealthStatus = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.npm_package_version || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      checks: {},
      system: {
        memory: { used: 0, total: 0, percentage: 0 },
        cpu: { usage: 0, loadAverage: [] },
        disk: { used: 0, total: 0, percentage: 0 }
      },
      services: {}
    };

    try {
      // Basic system checks
      await this.checkSystemHealth(healthStatus);

      // Service checks
      if (this.config.enableDatabaseCheck) {
        await this.checkDatabaseHealth(healthStatus);
      }

      if (this.config.enableRedisCheck) {
        await this.checkRedisHealth(healthStatus);
      }

      if (this.config.enableFileSystemCheck) {
        await this.checkFileSystemHealth(healthStatus);
      }

      // Application-specific checks
      await this.checkApplicationHealth(healthStatus);

      // External service checks
      if (this.config.enableExternalServiceCheck) {
        await this.checkExternalServices(healthStatus);
      }

      // Determine overall health status
      this.determineOverallHealth(healthStatus);

      // Record health check metrics
      const responseTime = Date.now() - startTime;
      if (metrics) {
        metrics.recordPerformance('health_check_duration', responseTime);
        metrics.incrementCounter('health_checks_total', { status: healthStatus.status });
      }

      logger.debug('Health check completed', {
        category: 'health',
        status: healthStatus.status,
        responseTime,
        checks: Object.keys(healthStatus.checks).length
      });

    } catch (error) {
      logger.error('Health check failed', { error });
      healthStatus.status = 'unhealthy';
      healthStatus.checks.general = {
        status: 'fail',
        message: 'Health check execution failed',
        details: { error: error.message }
      };
    }

    return healthStatus;
  }

  private async checkSystemHealth(healthStatus: HealthStatus): Promise<void> {
    try {
      // Memory check
      const memoryUsage = process.memoryUsage();
      const totalMemory = os.totalmem();
      const freeMemory = os.freemem();
      const usedMemory = totalMemory - freeMemory;
      const memoryPercentage = (usedMemory / totalMemory) * 100;

      healthStatus.system.memory = {
        used: usedMemory,
        total: totalMemory,
        percentage: Math.round(memoryPercentage * 100) / 100
      };

      healthStatus.checks.memory = {
        status: memoryPercentage > this.config.warningThresholds.memoryUsage ? 'warn' : 'pass',
        message: `Memory usage: ${Math.round(memoryPercentage)}%`,
        details: {
          heapUsed: Math.round(memoryUsage.heapUsed / 1024 / 1024),
          heapTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024),
          rss: Math.round(memoryUsage.rss / 1024 / 1024),
          external: Math.round(memoryUsage.external / 1024 / 1024)
        }
      };

      // CPU check
      const loadAverage = os.loadavg();
      const cpuCount = os.cpus().length;
      const cpuUsage = (loadAverage[0] / cpuCount) * 100;

      healthStatus.system.cpu = {
        usage: Math.round(cpuUsage * 100) / 100,
        loadAverage: loadAverage.map(load => Math.round(load * 100) / 100)
      };

      healthStatus.checks.cpu = {
        status: cpuUsage > this.config.warningThresholds.cpuUsage ? 'warn' : 'pass',
        message: `CPU usage: ${Math.round(cpuUsage)}%`,
        details: {
          loadAverage: loadAverage,
          cpuCount: cpuCount
        }
      };

      // Event loop lag check
      const eventLoopLag = await this.measureEventLoopLag();
      healthStatus.checks.eventLoop = {
        status: eventLoopLag > 100 ? 'warn' : 'pass',
        message: `Event loop lag: ${Math.round(eventLoopLag)}ms`,
        responseTime: eventLoopLag
      };

    } catch (error) {
      healthStatus.checks.system = {
        status: 'fail',
        message: 'System health check failed',
        details: { error: error.message }
      };
    }
  }

  private async checkDatabaseHealth(healthStatus: HealthStatus): Promise<void> {
    const startTime = Date.now();
    
    try {
      if (!this.dbPool) {
        throw new Error('Database pool not initialized');
      }

      // Test database connection
      const client = await this.dbPool.connect();
      
      try {
        // Simple query to test connectivity
        const result = await client.query('SELECT 1 as health_check');
        const responseTime = Date.now() - startTime;

        healthStatus.checks.database = {
          status: responseTime > this.config.warningThresholds.responseTime ? 'warn' : 'pass',
          message: `Database connection successful`,
          responseTime,
          details: {
            totalConnections: this.dbPool.totalCount,
            idleConnections: this.dbPool.idleCount,
            waitingClients: this.dbPool.waitingCount
          }
        };

        healthStatus.services.database = {
          status: 'available',
          responseTime,
          lastCheck: new Date().toISOString()
        };

      } finally {
        client.release();
      }

    } catch (error) {
      const responseTime = Date.now() - startTime;
      
      healthStatus.checks.database = {
        status: 'fail',
        message: 'Database connection failed',
        responseTime,
        details: { error: error.message }
      };

      healthStatus.services.database = {
        status: 'unavailable',
        lastCheck: new Date().toISOString(),
        error: error.message
      };
    }
  }

  private async checkRedisHealth(healthStatus: HealthStatus): Promise<void> {
    const startTime = Date.now();
    
    try {
      if (!this.redis) {
        throw new Error('Redis client not initialized');
      }

      // Test Redis connection
      const pong = await this.redis.ping();
      const responseTime = Date.now() - startTime;

      if (pong !== 'PONG') {
        throw new Error('Invalid Redis ping response');
      }

      // Get Redis info
      const info = await this.redis.info('memory');
      const memoryInfo = this.parseRedisInfo(info);

      healthStatus.checks.redis = {
        status: responseTime > this.config.warningThresholds.responseTime ? 'warn' : 'pass',
        message: 'Redis connection successful',
        responseTime,
        details: {
          memoryUsed: memoryInfo.used_memory_human,
          memoryPeak: memoryInfo.used_memory_peak_human,
          connectedClients: memoryInfo.connected_clients
        }
      };

      healthStatus.services.redis = {
        status: 'available',
        responseTime,
        lastCheck: new Date().toISOString()
      };

    } catch (error) {
      const responseTime = Date.now() - startTime;
      
      healthStatus.checks.redis = {
        status: 'fail',
        message: 'Redis connection failed',
        responseTime,
        details: { error: error.message }
      };

      healthStatus.services.redis = {
        status: 'unavailable',
        lastCheck: new Date().toISOString(),
        error: error.message
      };
    }
  }

  private async checkFileSystemHealth(healthStatus: HealthStatus): Promise<void> {
    try {
      const startTime = Date.now();
      
      // Check if we can write to temp directory
      const tempFile = path.join(os.tmpdir(), `health-check-${Date.now()}.tmp`);
      const testData = 'health check test';
      
      await fs.writeFile(tempFile, testData);
      const readData = await fs.readFile(tempFile, 'utf8');
      await fs.unlink(tempFile);
      
      const responseTime = Date.now() - startTime;

      if (readData !== testData) {
        throw new Error('File system read/write test failed');
      }

      // Get disk usage (simplified)
      const stats = await fs.stat(process.cwd());
      
      healthStatus.checks.filesystem = {
        status: 'pass',
        message: 'File system accessible',
        responseTime,
        details: {
          workingDirectory: process.cwd(),
          tempDirectory: os.tmpdir()
        }
      };

    } catch (error) {
      healthStatus.checks.filesystem = {
        status: 'fail',
        message: 'File system check failed',
        details: { error: error.message }
      };
    }
  }

  private async checkApplicationHealth(healthStatus: HealthStatus): Promise<void> {
    try {
      // Check if performance monitor is healthy
      if (performanceMonitor && typeof performanceMonitor.isHealthy === 'function') {
        const perfHealthy = performanceMonitor.isHealthy();
        healthStatus.checks.performance = {
          status: perfHealthy ? 'pass' : 'warn',
          message: perfHealthy ? 'Performance monitor healthy' : 'Performance monitor issues detected'
        };
      }

      // Check if cache is healthy
      if (cacheMiddleware && typeof cacheMiddleware.isHealthy === 'function') {
        const cacheHealthy = cacheMiddleware.isHealthy();
        healthStatus.checks.cache = {
          status: cacheHealthy ? 'pass' : 'warn',
          message: cacheHealthy ? 'Cache system healthy' : 'Cache system issues detected'
        };
      }

      // Check if logger is healthy
      if (logger && typeof logger.isHealthy === 'function') {
        const loggerHealthy = logger.isHealthy();
        healthStatus.checks.logger = {
          status: loggerHealthy ? 'pass' : 'warn',
          message: loggerHealthy ? 'Logger healthy' : 'Logger issues detected'
        };
      }

      // Check if metrics system is healthy
      if (metrics && typeof metrics.isHealthy === 'function') {
        const metricsHealthy = metrics.isHealthy();
        healthStatus.checks.metrics = {
          status: metricsHealthy ? 'pass' : 'warn',
          message: metricsHealthy ? 'Metrics system healthy' : 'Metrics system issues detected'
        };
      }

    } catch (error) {
      healthStatus.checks.application = {
        status: 'fail',
        message: 'Application health check failed',
        details: { error: error.message }
      };
    }
  }

  private async checkExternalServices(healthStatus: HealthStatus): Promise<void> {
    // This would check external services like ByteRTC, third-party APIs, etc.
    // For now, we'll add a placeholder
    
    try {
      // Example: Check ByteRTC service availability
      // const byteRTCHealthy = await this.checkByteRTCHealth();
      
      healthStatus.checks.externalServices = {
        status: 'pass',
        message: 'External services check not implemented'
      };

    } catch (error) {
      healthStatus.checks.externalServices = {
        status: 'fail',
        message: 'External services check failed',
        details: { error: error.message }
      };
    }
  }

  private determineOverallHealth(healthStatus: HealthStatus): void {
    const checks = Object.values(healthStatus.checks);
    const failedChecks = checks.filter(check => check.status === 'fail');
    const warningChecks = checks.filter(check => check.status === 'warn');

    // Check if any critical services are failing
    const criticalServicesFailing = this.config.criticalServices.some(service => {
      const check = healthStatus.checks[service];
      return check && check.status === 'fail';
    });

    if (failedChecks.length > 0 || criticalServicesFailing) {
      healthStatus.status = 'unhealthy';
    } else if (warningChecks.length > 0) {
      healthStatus.status = 'degraded';
    } else {
      healthStatus.status = 'healthy';
    }
  }

  private async measureEventLoopLag(): Promise<number> {
    return new Promise((resolve) => {
      const start = process.hrtime.bigint();
      setImmediate(() => {
        const lag = Number(process.hrtime.bigint() - start) / 1000000; // Convert to milliseconds
        resolve(lag);
      });
    });
  }

  private parseRedisInfo(info: string): any {
    const result: any = {};
    const lines = info.split('\r\n');
    
    for (const line of lines) {
      if (line.includes(':')) {
        const [key, value] = line.split(':');
        result[key] = value;
      }
    }
    
    return result;
  }

  public getLastHealthCheck(): HealthStatus | null {
    return this.lastHealthCheck;
  }

  public cleanup(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }
    
    if (this.dbPool) {
      this.dbPool.end();
    }
    
    if (this.redis) {
      this.redis.quit();
    }
  }
}

// Create singleton instance
const healthChecker = new HealthChecker();

// Health check routes

// Basic health check endpoint
router.get('/', async (req: Request, res: Response) => {
  try {
    const healthStatus = await healthChecker.performHealthCheck();
    
    const statusCode = healthStatus.status === 'healthy' ? 200 : 
                      healthStatus.status === 'degraded' ? 200 : 503;

    res.status(statusCode).json({
      status: healthStatus.status,
      timestamp: healthStatus.timestamp,
      uptime: healthStatus.uptime
    });

  } catch (error) {
    logger.error('Health check endpoint error', { error });
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Health check failed'
    });
  }
});

// Detailed health check endpoint
router.get('/detailed', async (req: Request, res: Response) => {
  try {
    const healthStatus = await healthChecker.performHealthCheck();
    
    const statusCode = healthStatus.status === 'healthy' ? 200 : 
                      healthStatus.status === 'degraded' ? 200 : 503;

    res.status(statusCode).json(healthStatus);

  } catch (error) {
    logger.error('Detailed health check endpoint error', { error });
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Detailed health check failed'
    });
  }
});

// Liveness probe (for Kubernetes)
router.get('/live', (req: Request, res: Response) => {
  // Simple liveness check - just return 200 if the process is running
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Readiness probe (for Kubernetes)
router.get('/ready', async (req: Request, res: Response) => {
  try {
    const lastHealthCheck = healthChecker.getLastHealthCheck();
    
    if (!lastHealthCheck) {
      // No health check performed yet, do a quick one
      const healthStatus = await healthChecker.performHealthCheck();
      const isReady = healthStatus.status !== 'unhealthy';
      
      res.status(isReady ? 200 : 503).json({
        status: isReady ? 'ready' : 'not_ready',
        timestamp: new Date().toISOString(),
        health: healthStatus.status
      });
    } else {
      // Use last health check result
      const isReady = lastHealthCheck.status !== 'unhealthy';
      
      res.status(isReady ? 200 : 503).json({
        status: isReady ? 'ready' : 'not_ready',
        timestamp: new Date().toISOString(),
        health: lastHealthCheck.status,
        lastCheck: lastHealthCheck.timestamp
      });
    }

  } catch (error) {
    logger.error('Readiness check endpoint error', { error });
    res.status(503).json({
      status: 'not_ready',
      timestamp: new Date().toISOString(),
      error: 'Readiness check failed'
    });
  }
});

// Startup probe (for Kubernetes)
router.get('/startup', async (req: Request, res: Response) => {
  try {
    // Check if application has started up properly
    const uptime = process.uptime();
    const minStartupTime = 10; // Minimum 10 seconds to consider started
    
    if (uptime < minStartupTime) {
      res.status(503).json({
        status: 'starting',
        timestamp: new Date().toISOString(),
        uptime: uptime
      });
      return;
    }

    // Perform basic health check
    const healthStatus = await healthChecker.performHealthCheck();
    const isStarted = healthStatus.status !== 'unhealthy';
    
    res.status(isStarted ? 200 : 503).json({
      status: isStarted ? 'started' : 'not_started',
      timestamp: new Date().toISOString(),
      uptime: uptime,
      health: healthStatus.status
    });

  } catch (error) {
    logger.error('Startup check endpoint error', { error });
    res.status(503).json({
      status: 'not_started',
      timestamp: new Date().toISOString(),
      error: 'Startup check failed'
    });
  }
});

// Metrics endpoint for Prometheus
router.get('/metrics', async (req: Request, res: Response) => {
  try {
    const healthStatus = await healthChecker.performHealthCheck();
    
    // Convert health status to Prometheus metrics format
    let metricsOutput = '';
    
    // Health status metric
    metricsOutput += `# HELP app_health_status Application health status (1=healthy, 0.5=degraded, 0=unhealthy)\n`;
    metricsOutput += `# TYPE app_health_status gauge\n`;
    const healthValue = healthStatus.status === 'healthy' ? 1 : 
                       healthStatus.status === 'degraded' ? 0.5 : 0;
    metricsOutput += `app_health_status ${healthValue}\n\n`;

    // System metrics
    metricsOutput += `# HELP app_memory_usage_percent Memory usage percentage\n`;
    metricsOutput += `# TYPE app_memory_usage_percent gauge\n`;
    metricsOutput += `app_memory_usage_percent ${healthStatus.system.memory.percentage}\n\n`;

    metricsOutput += `# HELP app_cpu_usage_percent CPU usage percentage\n`;
    metricsOutput += `# TYPE app_cpu_usage_percent gauge\n`;
    metricsOutput += `app_cpu_usage_percent ${healthStatus.system.cpu.usage}\n\n`;

    // Uptime metric
    metricsOutput += `# HELP app_uptime_seconds Application uptime in seconds\n`;
    metricsOutput += `# TYPE app_uptime_seconds counter\n`;
    metricsOutput += `app_uptime_seconds ${healthStatus.uptime}\n\n`;

    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.status(200).send(metricsOutput);

  } catch (error) {
    logger.error('Metrics endpoint error', { error });
    res.status(500).json({
      error: 'Failed to generate metrics'
    });
  }
});

// Health check history endpoint
router.get('/history', (req: Request, res: Response) => {
  try {
    const lastHealthCheck = healthChecker.getLastHealthCheck();
    
    res.status(200).json({
      lastCheck: lastHealthCheck,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('Health history endpoint error', { error });
    res.status(500).json({
      error: 'Failed to get health history'
    });
  }
});

export default router;
export { healthChecker, HealthChecker, HealthStatus, HealthConfig };