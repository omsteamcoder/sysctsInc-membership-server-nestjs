import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Logger,
} from "@nestjs/common";
import { Pool } from "pg";
import * as dotenv from "dotenv";

dotenv.config();

@Injectable()
export class PostgresService implements OnModuleInit, OnModuleDestroy {
  private pool: Pool;
  private readonly logger = new Logger(PostgresService.name);

  constructor() {
    // OPTIMIZATION: Fine-tuned connection pool settings
    this.pool = new Pool({
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: Number(process.env.DB_PORT),
      max: Number(process.env.DB_POOL_MAX) || 20, // Reduced from 50 to prevent overconnection
      min: 5, // Keep some connections ready
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000, // Reduced from 10000
      maxUses: 7500,
      // OPTIMIZATION: Add connection health checks
      allowExitOnIdle: false,
    });

    this.pool.on("connect", () => {
      this.logger.debug("New database connection established");
    });

    this.pool.on("error", (err) => {
      this.logger.error("Database pool error", err);
    });
  }

  async onModuleInit() {
    try {
      await this.pool.query("SELECT 1");
      this.logger.log("✅ Database connected successfully");
    } catch (error) {
      this.logger.error("❌ Database connection failed:", error);
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  async query(text: string, params?: any[]) {
    const start = Date.now();

    try {
      const result = await this.pool.query(text, params); // ✔ no manual connect()

      const duration = Date.now() - start;
      if (duration > 200) {
        this.logger.warn(
          `🐌 Slow query (${duration}ms): ${text.substring(0, 100)}`
        );
      }

      return result;
    } catch (err) {
      this.logger.error(`❌ Query failed: ${text}`, err);
      throw err;
    }
  }

  async getClient() {
    return await this.pool.connect();
  }

  // OPTIMIZATION: Add connection pool metrics
  getPoolMetrics() {
    return {
      totalCount: this.pool.totalCount,
      idleCount: this.pool.idleCount,
      waitingCount: this.pool.waitingCount,
    };
  }
}
