import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';
import crypto from 'crypto';
import logger, { LogCategory } from '../utils/logger';
import metrics from '../utils/metrics';

// Cache configuration interface
interface CacheConfig {
  enabled: boolean;
  defaultTTL: number;
  maxTTL: number;
  keyPrefix: string;
  enableRedis: boolean;
  redisUrl: string;
  enableMemoryCache: boolean;
  memoryCacheSize: number;
  enableETag: boolean;
  enableLastModified: boolean;
  enableConditionalRequests: boolean;
  cacheableStatusCodes: number[];
  cacheableMethods: string[];
  excludePaths: string[];
  excludeHeaders: string[];
  varyHeaders: string[];
  enableCompression: boolean;
  enableStaleWhileRevalidate: boolean;
  staleWhileRevalidateTTL: number;
}

// Cache entry interface
interface CacheEntry {
  data: any;
  headers: Record<string, string>;
  statusCode: number;
  timestamp: number;
  ttl: number;
  etag?: string;
  lastModified?: string;
  contentType?: string;
  compressed?: boolean;
}

// Memory cache implementation
class MemoryCache {
  private cache: Map<string, CacheEntry>;
  private maxSize: number;
  private accessOrder: string[];

  constructor(maxSize: number = 1000) {
    this.cache = new Map();
    this.maxSize = maxSize;
    this.accessOrder = [];
  }

  get(key: string): CacheEntry | null {
    const entry = this.cache.get(key);
    
    if (!entry) {
      return null;
    }

    // Check if expired
    if (Date.now() > entry.timestamp + entry.ttl * 1000) {
      this.cache.delete(key);
      this.removeFromAccessOrder(key);
      return null;
    }

    // Update access order
    this.updateAccessOrder(key);
    return entry;
  }

  set(key: string, entry: CacheEntry): void {
    // Remove oldest entries if cache is full
    while (this.cache.size >= this.maxSize) {
      const oldestKey = this.accessOrder.shift();
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(key, entry);
    this.updateAccessOrder(key);
  }

  delete(key: string): void {
    this.cache.delete(key);
    this.removeFromAccessOrder(key);
  }

  clear(): void {
    this.cache.clear();
    this.accessOrder = [];
  }

  size(): number {
    return this.cache.size;
  }

  private updateAccessOrder(key: string): void {
    this.removeFromAccessOrder(key);
    this.accessOrder.push(key);
  }

  private removeFromAccessOrder(key: string): void {
    const index = this.accessOrder.indexOf(key);
    if (index > -1) {
      this.accessOrder.splice(index, 1);
    }
  }

  // Get cache statistics
  getStats(): any {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      hitRate: 0, // Would need to track hits/misses
      memoryUsage: this.estimateMemoryUsage()
    };
  }

  private estimateMemoryUsage(): number {
    let totalSize = 0;
    for (const [key, entry] of this.cache) {
      totalSize += key.length * 2; // Approximate string size
      totalSize += JSON.stringify(entry).length * 2;
    }
    return totalSize;
  }
}

class CacheMiddleware {
  private config: CacheConfig;
  private redis: Redis | null = null;
  private memoryCache: MemoryCache;
  private hitCount: number = 0;
  private missCount: number = 0;

  constructor() {
    this.config = this.getConfig();
    this.memoryCache = new MemoryCache(this.config.memoryCacheSize);
    this.initializeRedis();
  }

  private getConfig(): CacheConfig {
    return {
      enabled: process.env.CACHE_ENABLED !== 'false',
      defaultTTL: parseInt(process.env.CACHE_DEFAULT_TTL || '300'), // 5 minutes
      maxTTL: parseInt(process.env.CACHE_MAX_TTL || '86400'), // 24 hours
      keyPrefix: process.env.CACHE_KEY_PREFIX || 'pomomate:cache:',
      enableRedis: process.env.CACHE_REDIS_ENABLED === 'true',
      redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
      enableMemoryCache: process.env.CACHE_MEMORY_ENABLED !== 'false',
      memoryCacheSize: parseInt(process.env.CACHE_MEMORY_SIZE || '1000'),
      enableETag: process.env.CACHE_ETAG !== 'false',
      enableLastModified: process.env.CACHE_LAST_MODIFIED !== 'false',
      enableConditionalRequests: process.env.CACHE_CONDITIONAL !== 'false',
      cacheableStatusCodes: [200, 201, 300, 301, 302, 304, 404, 410],
      cacheableMethods: ['GET', 'HEAD'],
      excludePaths: (process.env.CACHE_EXCLUDE_PATHS || '/api/auth,/api/upload,/api/websocket').split(','),
      excludeHeaders: ['authorization', 'cookie', 'set-cookie'],
      varyHeaders: ['accept-encoding', 'accept-language', 'user-agent'],
      enableCompression: process.env.CACHE_COMPRESSION !== 'false',
      enableStaleWhileRevalidate: process.env.CACHE_STALE_WHILE_REVALIDATE === 'true',
      staleWhileRevalidateTTL: parseInt(process.env.CACHE_STALE_TTL || '3600') // 1 hour
    };
  }

  private async initializeRedis(): Promise<void> {
    if (!this.config.enableRedis) {
      return;
    }

    try {
      this.redis = new Redis({
        host: this.config.redisUrl.includes('://') ? 
          new URL(this.config.redisUrl).hostname : 
          this.config.redisUrl.split(':')[0],
        port: this.config.redisUrl.includes('://') ? 
          parseInt(new URL(this.config.redisUrl).port) || 6379 : 
          parseInt(this.config.redisUrl.split(':')[1]) || 6379,
        retryDelayOnFailover: 100,
        maxRetriesPerRequest: 3,
        lazyConnect: true
      });

      this.redis.on('connect', () => {
        logger.info('Redis cache connected');
      });

      this.redis.on('error', (error) => {
        logger.error('Redis cache error', { error });
        this.redis = null;
      });

      await this.redis.connect();
    } catch (error) {
      logger.error('Failed to initialize Redis cache', { error });
      this.redis = null;
    }
  }

  // Main cache middleware
  public middleware(ttl?: number) {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled || !this.shouldCache(req)) {
        return next();
      }

      const cacheKey = this.generateCacheKey(req);
      const cacheTTL = ttl || this.config.defaultTTL;

      try {
        // Check for cached response
        const cachedEntry = await this.get(cacheKey);
        
        if (cachedEntry) {
          // Handle conditional requests
          if (this.config.enableConditionalRequests && this.handleConditionalRequest(req, res, cachedEntry)) {
            return;
          }

          // Serve cached response
          this.serveCachedResponse(res, cachedEntry);
          this.hitCount++;
          
          // Record cache hit metric
          if (metrics) {
            metrics.recordPerformance('cache_hit', 0);
          }

          logger.debug('Cache hit', {
            category: LogCategory.PERFORMANCE,
            cacheKey,
            requestId: (req as any).id
          });

          return;
        }

        // Cache miss - continue with request processing
        this.missCount++;
        
        // Record cache miss metric
        if (metrics) {
          metrics.recordPerformance('cache_miss', 0);
        }

        logger.debug('Cache miss', {
          category: LogCategory.PERFORMANCE,
          cacheKey,
          requestId: (req as any).id
        });

        // Intercept response to cache it
        this.interceptResponse(req, res, cacheKey, cacheTTL);

      } catch (error) {
        logger.error('Cache middleware error', { error, cacheKey });
      }

      next();
    };
  }

  // Static file caching middleware
  public staticCache(ttl: number = 86400) {
    return this.middleware(ttl);
  }

  // API response caching middleware
  public apiCache(ttl: number = 300) {
    return this.middleware(ttl);
  }

  // User-specific caching middleware
  public userCache(ttl: number = 600) {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled || !this.shouldCache(req)) {
        return next();
      }

      const userId = (req as any).user?.id;
      if (!userId) {
        return next();
      }

      const cacheKey = this.generateUserCacheKey(req, userId);
      
      try {
        const cachedEntry = await this.get(cacheKey);
        
        if (cachedEntry) {
          this.serveCachedResponse(res, cachedEntry);
          this.hitCount++;
          return;
        }

        this.missCount++;
        this.interceptResponse(req, res, cacheKey, ttl);

      } catch (error) {
        logger.error('User cache middleware error', { error, cacheKey, userId });
      }

      next();
    };
  }

  // Cache invalidation middleware
  public invalidateCache(pattern?: string) {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled) {
        return next();
      }

      res.on('finish', async () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            if (pattern) {
              await this.invalidatePattern(pattern);
            } else {
              const cacheKey = this.generateCacheKey(req);
              await this.delete(cacheKey);
            }

            logger.debug('Cache invalidated', {
              category: LogCategory.PERFORMANCE,
              pattern: pattern || this.generateCacheKey(req),
              requestId: (req as any).id
            });

          } catch (error) {
            logger.error('Cache invalidation error', { error, pattern });
          }
        }
      });

      next();
    };
  }

  // ETag middleware
  public etagMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled || !this.config.enableETag) {
        return next();
      }

      const originalSend = res.send;
      const self = this;
      
      res.send = function(body: any) {
        if (body && res.statusCode === 200) {
          const etag = self.generateETag(body);
          res.set('ETag', etag);

          // Check if client has matching ETag
          const clientETag = req.get('if-none-match');
          if (clientETag === etag) {
            res.status(304).end();
            return res;
          }
        }

        return originalSend.call(this, body);
      };

      next();
    };
  }

  // Last-Modified middleware
  public lastModifiedMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled || !this.config.enableLastModified) {
        return next();
      }

      const lastModified = new Date().toUTCString();
      res.set('Last-Modified', lastModified);

      // Check if client has newer version
      const clientLastModified = req.get('if-modified-since');
      if (clientLastModified && new Date(clientLastModified) >= new Date(lastModified)) {
        res.status(304).end();
        return;
      }

      next();
    };
  }

  // Cache warming middleware
  public warmCache(urls: string[], ttl: number = 3600) {
    return async (req: Request, res: Response, next: NextFunction) => {
      // Warm cache in background
      setImmediate(async () => {
        for (const url of urls) {
          try {
            const cacheKey = this.generateCacheKeyFromUrl(url);
            const exists = await this.exists(cacheKey);
            
            if (!exists) {
              // In a real implementation, you would make a request to warm the cache
              logger.debug('Cache warming', { url, cacheKey });
            }
          } catch (error) {
            logger.error('Cache warming error', { error, url });
          }
        }
      });

      next();
    };
  }

  // Private helper methods
  private shouldCache(req: Request): boolean {
    // Check method
    if (!this.config.cacheableMethods.includes(req.method)) {
      return false;
    }

    // Check excluded paths
    if (this.config.excludePaths.some(path => req.path.startsWith(path))) {
      return false;
    }

    // Check for cache-control headers
    const cacheControl = req.get('cache-control');
    if (cacheControl && (cacheControl.includes('no-cache') || cacheControl.includes('no-store'))) {
      return false;
    }

    return true;
  }

  private generateCacheKey(req: Request): string {
    const url = req.originalUrl || req.url;
    const method = req.method;
    const varyHeaders = this.config.varyHeaders
      .map(header => `${header}:${req.get(header) || ''}`)
      .join('|');
    
    const keyData = `${method}:${url}:${varyHeaders}`;
    const hash = crypto.createHash('md5').update(keyData).digest('hex');
    
    return `${this.config.keyPrefix}${hash}`;
  }

  private generateUserCacheKey(req: Request, userId: string): string {
    const baseKey = this.generateCacheKey(req);
    return `${baseKey}:user:${userId}`;
  }

  private generateCacheKeyFromUrl(url: string): string {
    const hash = crypto.createHash('md5').update(`GET:${url}:`).digest('hex');
    return `${this.config.keyPrefix}${hash}`;
  }

  private generateETag(body: any): string {
    const content = typeof body === 'string' ? body : JSON.stringify(body);
    return `"${crypto.createHash('md5').update(content).digest('hex')}"`;
  }

  private async get(key: string): Promise<CacheEntry | null> {
    try {
      // Try memory cache first
      if (this.config.enableMemoryCache) {
        const memoryEntry = this.memoryCache.get(key);
        if (memoryEntry) {
          return memoryEntry;
        }
      }

      // Try Redis cache
      if (this.redis) {
        const redisData = await this.redis.get(key);
        if (redisData) {
          const entry = JSON.parse(redisData) as CacheEntry;
          
          // Store in memory cache for faster access
          if (this.config.enableMemoryCache) {
            this.memoryCache.set(key, entry);
          }
          
          return entry;
        }
      }

      return null;
    } catch (error) {
      logger.error('Cache get error', { error, key });
      return null;
    }
  }

  private async set(key: string, entry: CacheEntry): Promise<void> {
    try {
      // Store in memory cache
      if (this.config.enableMemoryCache) {
        this.memoryCache.set(key, entry);
      }

      // Store in Redis cache
      if (this.redis) {
        await this.redis.setex(key, entry.ttl, JSON.stringify(entry));
      }
    } catch (error) {
      logger.error('Cache set error', { error, key });
    }
  }

  private async delete(key: string): Promise<void> {
    try {
      // Delete from memory cache
      if (this.config.enableMemoryCache) {
        this.memoryCache.delete(key);
      }

      // Delete from Redis cache
      if (this.redis) {
        await this.redis.del(key);
      }
    } catch (error) {
      logger.error('Cache delete error', { error, key });
    }
  }

  private async exists(key: string): Promise<boolean> {
    try {
      // Check memory cache
      if (this.config.enableMemoryCache && this.memoryCache.get(key)) {
        return true;
      }

      // Check Redis cache
      if (this.redis) {
        const exists = await this.redis.exists(key);
        return exists === 1;
      }

      return false;
    } catch (error) {
      logger.error('Cache exists error', { error, key });
      return false;
    }
  }

  private async invalidatePattern(pattern: string): Promise<void> {
    try {
      // Clear memory cache (simple implementation)
      if (this.config.enableMemoryCache) {
        this.memoryCache.clear();
      }

      // Clear Redis cache by pattern
      if (this.redis) {
        const keys = await this.redis.keys(`${this.config.keyPrefix}*${pattern}*`);
        if (keys.length > 0) {
          await this.redis.del(...keys);
        }
      }
    } catch (error) {
      logger.error('Cache pattern invalidation error', { error, pattern });
    }
  }

  private handleConditionalRequest(req: Request, res: Response, entry: CacheEntry): boolean {
    // Handle If-None-Match (ETag)
    if (entry.etag) {
      const clientETag = req.get('if-none-match');
      if (clientETag === entry.etag) {
        res.status(304).end();
        return true;
      }
    }

    // Handle If-Modified-Since
    if (entry.lastModified) {
      const clientLastModified = req.get('if-modified-since');
      if (clientLastModified && new Date(clientLastModified) >= new Date(entry.lastModified)) {
        res.status(304).end();
        return true;
      }
    }

    return false;
  }

  private serveCachedResponse(res: Response, entry: CacheEntry): void {
    // Set headers
    Object.entries(entry.headers).forEach(([key, value]) => {
      res.set(key, value);
    });

    // Set cache headers
    res.set('X-Cache', 'HIT');
    res.set('X-Cache-Timestamp', new Date(entry.timestamp).toISOString());

    // Set status and send data
    res.status(entry.statusCode).send(entry.data);
  }

  private interceptResponse(req: Request, res: Response, cacheKey: string, ttl: number): void {
    const originalSend = res.send;
    const originalJson = res.json;
    const self = this;

    res.send = function(body: any) {
      if (self.shouldCacheResponse(res)) {
        self.cacheResponse(cacheKey, body, res, ttl);
      }
      return originalSend.call(this, body);
    };

    res.json = function(obj: any) {
      if (self.shouldCacheResponse(res)) {
        self.cacheResponse(cacheKey, obj, res, ttl);
      }
      return originalJson.call(this, obj);
    };
  }

  private shouldCacheResponse(res: Response): boolean {
    return this.config.cacheableStatusCodes.includes(res.statusCode);
  }

  private async cacheResponse(cacheKey: string, data: any, res: Response, ttl: number): Promise<void> {
    try {
      const headers: Record<string, string> = {};
      
      // Copy cacheable headers
      res.getHeaderNames().forEach(name => {
        if (!this.config.excludeHeaders.includes(name.toLowerCase())) {
          headers[name] = res.getHeader(name) as string;
        }
      });

      const entry: CacheEntry = {
        data,
        headers,
        statusCode: res.statusCode,
        timestamp: Date.now(),
        ttl: Math.min(ttl, this.config.maxTTL),
        etag: this.config.enableETag ? this.generateETag(data) : undefined,
        lastModified: this.config.enableLastModified ? new Date().toUTCString() : undefined,
        contentType: res.getHeader('content-type') as string,
        compressed: !!res.getHeader('content-encoding')
      };

      await this.set(cacheKey, entry);

      // Set cache headers
      res.set('X-Cache', 'MISS');
      res.set('Cache-Control', `public, max-age=${ttl}`);

    } catch (error) {
      logger.error('Cache response error', { error, cacheKey });
    }
  }

  // Public utility methods
  public async clearCache(): Promise<void> {
    try {
      if (this.config.enableMemoryCache) {
        this.memoryCache.clear();
      }

      if (this.redis) {
        const keys = await this.redis.keys(`${this.config.keyPrefix}*`);
        if (keys.length > 0) {
          await this.redis.del(...keys);
        }
      }

      logger.info('Cache cleared');
    } catch (error) {
      logger.error('Cache clear error', { error });
    }
  }

  public getStats(): any {
    const totalRequests = this.hitCount + this.missCount;
    const hitRate = totalRequests > 0 ? (this.hitCount / totalRequests) * 100 : 0;

    return {
      enabled: this.config.enabled,
      hitCount: this.hitCount,
      missCount: this.missCount,
      hitRate: Math.round(hitRate * 100) / 100,
      memoryCache: this.config.enableMemoryCache ? this.memoryCache.getStats() : null,
      redisConnected: !!this.redis?.status
    };
  }

  public getConfig(): CacheConfig {
    return { ...this.config };
  }

  public updateConfig(newConfig: Partial<CacheConfig>): void {
    this.config = { ...this.config, ...newConfig };
    logger.info('Cache configuration updated', { config: this.config });
  }

  // Health check
  public isHealthy(): boolean {
    try {
      if (this.config.enableRedis && !this.redis) {
        return false;
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  // Cleanup
  public async cleanup(): Promise<void> {
    if (this.redis) {
      await this.redis.quit();
    }
  }
}

// Create singleton instance
const cacheMiddleware = new CacheMiddleware();

export default cacheMiddleware;
export { CacheMiddleware, CacheConfig, CacheEntry };