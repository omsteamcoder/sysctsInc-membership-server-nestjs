import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class PerformanceMiddleware implements NestMiddleware {
  private readonly logger = new Logger('Performance');
  private requestStats = new Map();

  use(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();
    const { method, originalUrl, ip } = req;
    const requestId = `${method}_${originalUrl}_${Date.now()}`;

    // Store request start time
    this.requestStats.set(requestId, { startTime: start, method, url: originalUrl });

    res.on('finish', () => {
      const duration = Date.now() - start;
      const { statusCode } = res;
      const contentLength = res.get('content-length');

      // Remove from tracking
      this.requestStats.delete(requestId);

      // Log all requests with performance data
      this.logger.log(`${method} ${originalUrl} ${statusCode} ${duration}ms - ${contentLength || 0}b - IP: ${ip}`);

      // Performance categorization
      if (duration < 50) {
        this.logger.debug(`⚡ EXCELLENT: ${method} ${originalUrl} - ${duration}ms`);
      } else if (duration < 200) {
        this.logger.debug(`🚀 GOOD: ${method} ${originalUrl} - ${duration}ms`);
      } else if (duration < 500) {
        this.logger.warn(`⚠️  SLOW: ${method} ${originalUrl} - ${duration}ms`);
      } else {
        this.logger.error(`🐌 VERY SLOW: ${method} ${originalUrl} - ${duration}ms`);
      }

      // Detailed performance analysis
      this.logPerformanceMetrics(method, originalUrl, duration, statusCode);
    });

    next();
  }

  private logPerformanceMetrics(method: string, url: string, duration: number, statusCode: number) {
    const metrics = {
      timestamp: new Date().toISOString(),
      method,
      endpoint: url,
      responseTime: duration,
      statusCode,
      memoryUsage: process.memoryUsage(),
      uptime: process.uptime(),
    };

    // Log to console for immediate visibility
    console.log('📊 Performance Metrics:', JSON.stringify(metrics, null, 2));

    // Store in memory for aggregation (optional)
    this.aggregateMetrics(metrics);
  }

  private aggregateMetrics(metrics: any) {
    // Simple in-memory aggregation for demo
    // In production, push to monitoring service
  }

  getActiveRequests() {
    const now = Date.now();
    const active = Array.from(this.requestStats.values()).map(stat => ({
      ...stat,
      duration: now - stat.startTime
    }));
    return active;
  }
}