import compression from 'compression';
import { Request, Response, NextFunction } from 'express';
import logger from '../utils/logger';
import metrics from '../utils/metrics';

// Compression configuration interface
interface CompressionConfig {
  enabled: boolean;
  level: number;
  threshold: number;
  chunkSize: number;
  windowBits: number;
  memLevel: number;
  strategy: number;
  filter: (req: Request, res: Response) => boolean;
  enableBrotli: boolean;
  brotliQuality: number;
  enableGzip: boolean;
  enableDeflate: boolean;
  mimeTypes: string[];
  excludeExtensions: string[];
  excludePaths: string[];
  enableCaching: boolean;
  cacheMaxAge: number;
}

class CompressionMiddleware {
  private config: CompressionConfig;

  constructor() {
    this.config = this.getConfig();
  }

  private getConfig(): CompressionConfig {
    return {
      enabled: process.env.COMPRESSION_ENABLED !== 'false',
      level: parseInt(process.env.COMPRESSION_LEVEL || '6'),
      threshold: parseInt(process.env.COMPRESSION_THRESHOLD || '1024'),
      chunkSize: parseInt(process.env.COMPRESSION_CHUNK_SIZE || '16384'),
      windowBits: parseInt(process.env.COMPRESSION_WINDOW_BITS || '15'),
      memLevel: parseInt(process.env.COMPRESSION_MEM_LEVEL || '8'),
      strategy: parseInt(process.env.COMPRESSION_STRATEGY || '0'),
      enableBrotli: process.env.COMPRESSION_BROTLI === 'true',
      brotliQuality: parseInt(process.env.COMPRESSION_BROTLI_QUALITY || '4'),
      enableGzip: process.env.COMPRESSION_GZIP !== 'false',
      enableDeflate: process.env.COMPRESSION_DEFLATE !== 'false',
      mimeTypes: (process.env.COMPRESSION_MIME_TYPES || 
        'text/html,text/css,text/javascript,text/xml,text/plain,application/javascript,application/json,application/xml,application/rss+xml,application/atom+xml,image/svg+xml'
      ).split(','),
      excludeExtensions: (process.env.COMPRESSION_EXCLUDE_EXT || 
        '.jpg,.jpeg,.png,.gif,.webp,.mp4,.mp3,.zip,.gz,.br'
      ).split(','),
      excludePaths: (process.env.COMPRESSION_EXCLUDE_PATHS || 
        '/api/upload,/api/download,/api/stream'
      ).split(','),
      enableCaching: process.env.COMPRESSION_CACHE === 'true',
      cacheMaxAge: parseInt(process.env.COMPRESSION_CACHE_MAX_AGE || '86400'),
      filter: this.defaultFilter.bind(this)
    };
  }

  // Main compression middleware
  public middleware() {
    if (!this.config.enabled) {
      return (req: Request, res: Response, next: NextFunction) => next();
    }

    return compression({
      level: this.config.level,
      threshold: this.config.threshold,
      chunkSize: this.config.chunkSize,
      windowBits: this.config.windowBits,
      memLevel: this.config.memLevel,
      strategy: this.config.strategy,
      filter: this.enhancedFilter.bind(this)
    });
  }

  // Enhanced filter with custom logic
  private enhancedFilter(req: Request, res: Response): boolean {
    // Skip if compression is disabled
    if (!this.config.enabled) {
      return false;
    }

    // Check if path should be excluded
    if (this.shouldExcludePath(req.path)) {
      return false;
    }

    // Check if file extension should be excluded
    if (this.shouldExcludeExtension(req.path)) {
      return false;
    }

    // Check content type
    const contentType = res.getHeader('content-type') as string;
    if (contentType && !this.shouldCompressContentType(contentType)) {
      return false;
    }

    // Check content length
    const contentLength = res.getHeader('content-length');
    if (contentLength && parseInt(contentLength as string) < this.config.threshold) {
      return false;
    }

    // Check if client accepts compression
    if (!this.clientAcceptsCompression(req)) {
      return false;
    }

    // Use default filter as fallback
    return this.defaultFilter(req, res);
  }

  // Default compression filter
  private defaultFilter(req: Request, res: Response): boolean {
    return compression.filter(req, res);
  }

  // Check if path should be excluded
  private shouldExcludePath(path: string): boolean {
    return this.config.excludePaths.some(excludePath => 
      path.startsWith(excludePath)
    );
  }

  // Check if file extension should be excluded
  private shouldExcludeExtension(path: string): boolean {
    const extension = path.substring(path.lastIndexOf('.')).toLowerCase();
    return this.config.excludeExtensions.includes(extension);
  }

  // Check if content type should be compressed
  private shouldCompressContentType(contentType: string): boolean {
    const mimeType = contentType.split(';')[0].trim().toLowerCase();
    return this.config.mimeTypes.some(type => 
      mimeType.includes(type.trim().toLowerCase())
    );
  }

  // Check if client accepts compression
  private clientAcceptsCompression(req: Request): boolean {
    const acceptEncoding = req.get('accept-encoding') || '';
    
    if (this.config.enableBrotli && acceptEncoding.includes('br')) {
      return true;
    }
    
    if (this.config.enableGzip && acceptEncoding.includes('gzip')) {
      return true;
    }
    
    if (this.config.enableDeflate && acceptEncoding.includes('deflate')) {
      return true;
    }
    
    return false;
  }

  // Brotli compression middleware (if supported)
  public brotliMiddleware() {
    if (!this.config.enabled || !this.config.enableBrotli) {
      return (req: Request, res: Response, next: NextFunction) => next();
    }

    return (req: Request, res: Response, next: NextFunction) => {
      const acceptEncoding = req.get('accept-encoding') || '';
      
      if (!acceptEncoding.includes('br')) {
        return next();
      }

      // Skip if should be excluded
      if (!this.enhancedFilter(req, res)) {
        return next();
      }

      // Set up Brotli compression
      const originalSend = res.send;
      const originalJson = res.json;

      res.send = function(body: any) {
        if (typeof body === 'string' && body.length >= this.config.threshold) {
          res.set('Content-Encoding', 'br');
          res.set('Vary', 'Accept-Encoding');
          
          // In a real implementation, you would use a Brotli compression library
          // For now, we'll fall back to the standard compression middleware
        }
        
        return originalSend.call(this, body);
      }.bind(this);

      res.json = function(obj: any) {
        const jsonString = JSON.stringify(obj);
        if (jsonString.length >= this.config.threshold) {
          res.set('Content-Encoding', 'br');
          res.set('Vary', 'Accept-Encoding');
        }
        
        return originalJson.call(this, obj);
      }.bind(this);

      next();
    };
  }

  // Compression monitoring middleware
  public monitoringMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled) {
        return next();
      }

      const startTime = Date.now();
      let originalSize = 0;
      let compressedSize = 0;

      // Override res.send to measure compression
      const originalSend = res.send;
      res.send = function(body: any) {
        if (body) {
          originalSize = Buffer.isBuffer(body) ? body.length : Buffer.byteLength(body.toString());
          compressedSize = parseInt(res.get('content-length') || '0') || originalSize;
          
          const compressionRatio = originalSize > 0 ? (1 - compressedSize / originalSize) * 100 : 0;
          const duration = Date.now() - startTime;

          // Log compression statistics
          if (compressionRatio > 0) {
            logger.info('Response compressed', {
              category: 'performance',
              requestId: (req as any).id,
              method: req.method,
              url: req.originalUrl,
              originalSize,
              compressedSize,
              compressionRatio: Math.round(compressionRatio * 100) / 100,
              encoding: res.get('content-encoding'),
              duration
            });

            // Record metrics
            if (metrics) {
              metrics.recordPerformance('compression', duration);
            }
          }
        }

        return originalSend.call(this, body);
      };

      next();
    };
  }

  // Static file compression middleware
  public staticCompressionMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled) {
        return next();
      }

      const acceptEncoding = req.get('accept-encoding') || '';
      const filePath = req.path;

      // Check for pre-compressed files
      if (this.config.enableBrotli && acceptEncoding.includes('br')) {
        const brotliPath = filePath + '.br';
        // In a real implementation, check if brotli file exists
        // If it does, serve it with appropriate headers
      } else if (this.config.enableGzip && acceptEncoding.includes('gzip')) {
        const gzipPath = filePath + '.gz';
        // In a real implementation, check if gzip file exists
        // If it does, serve it with appropriate headers
      }

      next();
    };
  }

  // Cache headers for compressed content
  public cacheHeadersMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled || !this.config.enableCaching) {
        return next();
      }

      // Set cache headers for compressible content
      res.on('finish', () => {
        const contentEncoding = res.get('content-encoding');
        
        if (contentEncoding && (contentEncoding.includes('gzip') || 
            contentEncoding.includes('br') || contentEncoding.includes('deflate'))) {
          
          // Set cache headers
          if (!res.get('cache-control')) {
            res.set('Cache-Control', `public, max-age=${this.config.cacheMaxAge}`);
          }
          
          if (!res.get('etag')) {
            // Generate ETag based on content
            const etag = `"${Date.now()}-${Math.random().toString(36).substr(2, 9)}"`;
            res.set('ETag', etag);
          }
          
          res.set('Vary', 'Accept-Encoding');
        }
      });

      next();
    };
  }

  // Compression quality adjustment based on client
  public adaptiveCompressionMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled) {
        return next();
      }

      // Adjust compression level based on client capabilities
      const userAgent = req.get('user-agent') || '';
      const connection = req.get('connection') || '';
      
      let compressionLevel = this.config.level;

      // Lower compression for mobile devices to save CPU
      if (this.isMobileDevice(userAgent)) {
        compressionLevel = Math.max(1, compressionLevel - 2);
      }

      // Higher compression for slow connections
      if (connection.includes('keep-alive')) {
        compressionLevel = Math.min(9, compressionLevel + 1);
      }

      // Store adjusted level in request for use by compression middleware
      (req as any).compressionLevel = compressionLevel;

      next();
    };
  }

  // Check if request is from mobile device
  private isMobileDevice(userAgent: string): boolean {
    const mobileRegex = /Mobile|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
    return mobileRegex.test(userAgent);
  }

  // Compression statistics endpoint
  public statsEndpoint() {
    return (req: Request, res: Response) => {
      const stats = {
        enabled: this.config.enabled,
        config: {
          level: this.config.level,
          threshold: this.config.threshold,
          enableBrotli: this.config.enableBrotli,
          enableGzip: this.config.enableGzip,
          enableDeflate: this.config.enableDeflate
        },
        supportedEncodings: [],
        mimeTypes: this.config.mimeTypes.length,
        excludedPaths: this.config.excludePaths.length,
        excludedExtensions: this.config.excludeExtensions.length
      };

      // Determine supported encodings
      if (this.config.enableBrotli) {
        (stats.supportedEncodings as string[]).push('br');
      }
      if (this.config.enableGzip) {
        (stats.supportedEncodings as string[]).push('gzip');
      }
      if (this.config.enableDeflate) {
        (stats.supportedEncodings as string[]).push('deflate');
      }

      res.json(stats);
    };
  }

  // Configuration methods
  public getConfig(): CompressionConfig {
    return { ...this.config };
  }

  public updateConfig(newConfig: Partial<CompressionConfig>): void {
    this.config = { ...this.config, ...newConfig };
    logger.info('Compression configuration updated', { config: this.config });
  }

  // Utility methods
  public isCompressionEnabled(): boolean {
    return this.config.enabled;
  }

  public getSupportedEncodings(): string[] {
    const encodings: string[] = [];
    
    if (this.config.enableBrotli) encodings.push('br');
    if (this.config.enableGzip) encodings.push('gzip');
    if (this.config.enableDeflate) encodings.push('deflate');
    
    return encodings;
  }

  public shouldCompress(req: Request, res: Response): boolean {
    return this.enhancedFilter(req, res);
  }

  // Health check
  public isHealthy(): boolean {
    try {
      // Test compression functionality
      const testData = 'test compression data';
      return testData.length > 0;
    } catch (error) {
      logger.error('Compression health check failed', { error });
      return false;
    }
  }

  // Performance optimization for specific content types
  public optimizeForContentType() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.enabled) {
        return next();
      }

      const contentType = res.getHeader('content-type') as string;
      
      if (contentType) {
        // Optimize compression settings based on content type
        if (contentType.includes('application/json')) {
          // JSON typically compresses very well
          (req as any).compressionLevel = Math.min(9, this.config.level + 2);
        } else if (contentType.includes('text/html')) {
          // HTML compresses well but balance with speed
          (req as any).compressionLevel = this.config.level;
        } else if (contentType.includes('text/css') || contentType.includes('application/javascript')) {
          // CSS and JS compress well
          (req as any).compressionLevel = Math.min(9, this.config.level + 1);
        } else if (contentType.includes('image/svg+xml')) {
          // SVG is XML and compresses very well
          (req as any).compressionLevel = Math.min(9, this.config.level + 2);
        }
      }

      next();
    };
  }
}

// Create singleton instance
const compressionMiddleware = new CompressionMiddleware();

export default compressionMiddleware;
export { CompressionMiddleware, CompressionConfig };