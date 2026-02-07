// redis-cache.service.ts
import { Injectable, OnModuleDestroy, Logger } from "@nestjs/common";
import { createClient } from "redis";

@Injectable()
export class RedisCacheService implements OnModuleDestroy {
  private client: any;
  private readonly logger = new Logger(RedisCacheService.name);
  private isConnected = false;
  private prefix: string;

  private metrics = {
    hits: 0,
    misses: 0,
    sets: 0,
    deletes: 0,
    errors: 0,
  };

  constructor() {
    // Load DB index + prefix
    const redisDb = Number(process.env.REDIS_DB || 0);
    this.prefix = process.env.REDIS_PREFIX || "app";

    // Redis connection with DB support
    this.client = createClient({
      url: `redis://${process.env.REDIS_HOST || "localhost"}:${
        process.env.REDIS_PORT || 6379
      }`,
      ...(process.env.REDIS_PASSWORD && {
        password: process.env.REDIS_PASSWORD,
      }),
      database: redisDb,
      socket: {
        connectTimeout: 10000,
        keepAlive: true,
      },
      pingInterval: 30000,
    });

    this.setupEventHandlers();
    this.connect().catch(console.error);
  }

  // Prefix wrapper
  private k(key: string) {
    return `${this.prefix}:${key}`;
  }

  private setupEventHandlers() {
    this.client.on("error", (err: Error) => {
      this.metrics.errors++;
      this.isConnected = false;
      this.logger.error(`Redis Client Error: ${err.message}`);
    });

    this.client.on("connect", () => {
      this.logger.log(
        `🔄 Redis connecting (DB=${process.env.REDIS_DB}, PREFIX=${this.prefix})...`,
      );
    });

    this.client.on("ready", () => {
      this.isConnected = true;
      this.logger.log("✅ Redis connected successfully");
    });

    this.client.on("end", () => {
      this.isConnected = false;
      this.logger.log("🔴 Redis disconnected");
    });

    this.client.on("reconnecting", () => {
      this.logger.log("🔄 Redis reconnecting...");
    });
  }

  private async connect() {
    try {
      await this.client.connect();
    } catch (error) {
      this.logger.error("Failed to connect to Redis:", error);
    }
  }

  async delPattern(pattern: string): Promise<number> {
    if (!this.isConnected) return 0;

    try {
      // Use SCAN for production-safe pattern matching
      let cursor = "0";
      let totalDeleted = 0;
      do {
        const res = await this.client.scan(cursor, {
          MATCH: this.k(pattern),
          COUNT: 100,
        });
        cursor = res.cursor;
        const keys = res.keys;
        if (keys.length > 0) {
          const delCount = await this.client.del(keys);
          totalDeleted += delCount;
          this.metrics.deletes += delCount;
        }
      } while (cursor !== "0");

      return totalDeleted;
    } catch (error) {
      this.metrics.errors++;
      this.logger.error(`Redis DEL pattern error for ${pattern}:`, error);
      return 0;
    }
  }

  // ADD THIS METHOD: Get all keys matching a pattern
  async keys(pattern: string): Promise<string[]> {
    if (!this.isConnected) return [];

    try {
      let cursor = "0";
      const allKeys: string[] = [];

      do {
        const res = await this.client.scan(cursor, {
          MATCH: this.k(pattern),
          COUNT: 100,
        });
        cursor = res.cursor;
        const keys = res.keys;

        // Remove prefix from keys before returning
        keys.forEach((key) => {
          if (key.startsWith(`${this.prefix}:`)) {
            allKeys.push(key.substring(this.prefix.length + 1)); // Remove prefix
          }
        });
      } while (cursor !== "0");

      return allKeys;
    } catch (error) {
      this.metrics.errors++;
      this.logger.error(`Redis KEYS error for ${pattern}:`, error);
      return [];
    }
  }

  // ADD THIS METHOD: Get key information
  async getKeyInfo(key: string): Promise<any> {
    if (!this.isConnected) return null;

    try {
      // Get TTL
      const ttl = await this.client.ttl(this.k(key));

      // Get memory usage if available
      let memoryUsage = null;
      try {
        memoryUsage = await this.client.memoryUsage(this.k(key));
      } catch (e) {
        // Memory command not available
      }

      // Get type
      const type = await this.client.type(this.k(key));

      return {
        key,
        ttl,
        memoryUsage,
        type,
        lastAccess: Date.now(), // Note: Redis doesn't track last access by default
      };
    } catch (error) {
      this.metrics.errors++;
      this.logger.error(`Redis KEYINFO error for ${key}:`, error);
      return null;
    }
  }

  // ADD THIS METHOD: Clear all cache
  async flushAll(): Promise<void> {
    if (!this.isConnected) return;

    try {
      await this.client.flushAll();
      this.logger.log("Redis cache flushed successfully");
    } catch (error) {
      this.metrics.errors++;
      this.logger.error("Redis FLUSHALL error:", error);
    }
  }

  // ADD THIS METHOD: Get cache stats
  async getStats(): Promise<any> {
    if (!this.isConnected) return { connected: false };

    try {
      const info = await this.client.info();
      return {
        connected: true,
        version: info.redis_version,
        used_memory: info.used_memory_human,
        total_keys: info.db0?.keys || 0,
        ...this.metrics,
      };
    } catch (error: any) {
      return {
        connected: true,
        error: error.message,
        ...this.metrics,
      };
    }
  }

  async get(key: string): Promise<any> {
    if (!this.isConnected) return null;

    try {
      const value = await this.client.get(this.k(key));
      if (value) {
        this.metrics.hits++;
        return JSON.parse(value);
      } else {
        this.metrics.misses++;
        return null;
      }
    } catch (error) {
      this.metrics.errors++;
      this.logger.error(`Redis GET error for ${key}:`, error);
      return null;
    }
  }

  async set(key: string, value: any, ttl?: number): Promise<void> {
    if (!this.isConnected) return;

    try {
      const stringValue = JSON.stringify(value);

      if (ttl) {
        await this.client.setEx(this.k(key), ttl, stringValue);
      } else {
        await this.client.set(this.k(key), stringValue);
      }

      this.metrics.sets++;
    } catch (error) {
      this.metrics.errors++;
      this.logger.error(`Redis SET error for ${key}:`, error);
    }
  }

  async del(key: string): Promise<void> {
    if (!this.isConnected) return;

    try {
      await this.client.del(this.k(key));
      this.metrics.deletes++;
    } catch (error) {
      this.metrics.errors++;
      this.logger.error(`Redis DEL error for ${key}:`, error);
    }
  }

  async onModuleDestroy() {
    if (this.client && this.isConnected) {
      await this.client.quit();
    }
  }

  getMetrics() {
    return {
      connected: this.isConnected,
      ...this.metrics,
    };
  }
}
