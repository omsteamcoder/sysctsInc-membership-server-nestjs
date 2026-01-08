import {
  Injectable,
  Logger,
  ConflictException,
  InternalServerErrorException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";
import * as argon2 from "argon2";

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private performanceMetrics = {
    dbQueries: 0,
    cacheHits: 0,
    cacheMisses: 0,
    totalRequests: 0,
  };

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService
  ) {}

  async getAll(
    query: { role?: string; legacy_user?: boolean; search?: string } = {}
  ) {
    this.performanceMetrics.totalRequests++;

    const cacheKey = `users:${JSON.stringify(query)}`;
    this.logger.debug(`Checking cache for key: ${cacheKey}`);

    const startTime = Date.now();

    try {
      const cached = await this.cache.get(cacheKey);
      this.logger.debug(`Cache lookup result: ${cached ? "HIT" : "MISS"}`);

      if (cached) {
        this.performanceMetrics.cacheHits++;
        const duration = Date.now() - startTime;
        this.logger.log(`✅ Cache HIT for ${cacheKey} - ${duration}ms`);
        return cached;
      }

      this.performanceMetrics.cacheMisses++;
      this.performanceMetrics.dbQueries++;

      this.logger.debug(`❌ Cache MISS for ${cacheKey} - querying database`);
      const dbStartTime = Date.now();

      // Updated query with search functionality
      let sql = `
      SELECT 
        u.id, 
        u.full_name, 
        u.email, 
        u.mobile,
        u.role_id,
        r.name as role_name,
        r.permissions,
        u.legacy_user_flag,
        u.registration_source,
        u.mobile_verified,
        u.pan_number,
        u.device_id,
        u.last_login_at,
        u.login_count,
        u.created_at, 
        u.updated_at,
        u.password_hash,
        u.email_verified,
        CASE 
          WHEN p.user_id IS NOT NULL THEN true 
          ELSE false 
        END as has_profile
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN profile p ON u.id = p.user_id
      WHERE 1=1
    `;

      const params: any[] = [];
      let paramCount = 1;

      if (query.role) {
        sql += ` AND r.name = $${paramCount}`;
        params.push(query.role);
        paramCount++;
      }

      if (query.legacy_user !== undefined) {
        sql += ` AND u.legacy_user_flag = $${paramCount}`;
        params.push(query.legacy_user);
        paramCount++;
      }

      if (query.search) {
        sql += ` AND (
        u.full_name ILIKE $${paramCount} OR 
        u.email ILIKE $${paramCount} OR 
        u.mobile ILIKE $${paramCount}
      )`;
        params.push(`%${query.search}%`);
        paramCount++;
      }

      sql += ` ORDER BY u.created_at DESC`;

      const res = await this.db.query(sql, params);
      const dbDuration = Date.now() - dbStartTime;

      // Data transformation
      const transformedRows = res.rows.map((row) => {
        const hashValue = row.password_hash;
        const hasPassword =
          hashValue != null && String(hashValue).trim().length > 0;

        const { password_hash, ...safeRow } = row;

        return {
          ...safeRow,
          hasPassword,
          can_login: hasPassword,
        };
      });

      // Cache the transformed data
      const cacheStartTime = Date.now();
      await this.cache.set(cacheKey, transformedRows, 30);
      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.getAll() - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`
      );

      return transformedRows;
    } catch (error) {
      this.logger.error("Error in Users.getAll():", error);
      throw error;
    }
  }
  async create(data: {
    full_name: string;
    email: string;
    mobile?: string;
    password: string;
    role_id?: number;
    legacy_user_flag?: boolean;
    registration_source?: string;
  }) {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    try {
      // Check if email exists
      const existingEmail = await this.db.query(
        `SELECT 1 FROM users WHERE email = $1 LIMIT 1`,
        [data.email]
      );

      if (existingEmail.rows.length > 0) {
        throw new ConflictException("Email already exists.");
      }

      // Check if mobile exists (if provided)
      if (data.mobile) {
        const existingMobile = await this.db.query(
          `SELECT 1 FROM users WHERE mobile = $1 LIMIT 1`,
          [data.mobile]
        );

        if (existingMobile.rows.length > 0) {
          throw new ConflictException("Mobile number already exists.");
        }
      }

      // Hash password
      const hashStartTime = Date.now();
      const hashedPassword = await argon2.hash(data.password, {
        type: argon2.argon2id,
        memoryCost: 2048,
        timeCost: 2,
        parallelism: 1,
      });
      const hashDuration = Date.now() - hashStartTime;
      this.logger.debug(`🔐 Argon2 password hash time: ${hashDuration}ms`);

      // Get default role if not specified
      let roleId = data.role_id;
      if (!roleId) {
        const defaultRole = await this.db.query(
          `SELECT id FROM roles WHERE name = 'user' LIMIT 1`
        );
        roleId = defaultRole.rows[0]?.id || 3; // default to 'user' role
      }

      // Insert user
      const dbStartTime = Date.now();
      const res = await this.db.query(
        `INSERT INTO users (
          full_name, email, mobile, password_hash, role_id, 
          legacy_user_flag, registration_source, created_at
        ) 
        VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) 
        RETURNING id, full_name, email, mobile, role_id, legacy_user_flag, created_at`,
        [
          data.full_name,
          data.email,
          data.mobile,
          hashedPassword,
          roleId,
          data.legacy_user_flag || false,
          data.registration_source || "web",
        ]
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await Promise.all([
        this.cache.del("users:all"),
        this.cache.del(
          `users:{"legacy_user":${data.legacy_user_flag || false}}`
        ),
      ]);
      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.create() - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`
      );

      return res.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        if (error.constraint === "users_email_key") {
          throw new ConflictException("Email already exists.");
        } else if (error.constraint === "users_mobile_key") {
          throw new ConflictException("Mobile number already exists.");
        }
      }

      this.logger.error("Error in Users.create():", error);
      throw new InternalServerErrorException("Failed to create user.");
    }
  }

  async getById(id: number) {
    this.performanceMetrics.totalRequests++;
    const cacheKey = `user:${id}`;
    const startTime = Date.now();

    try {
      const cached = await this.cache.get(cacheKey);

      if (cached) {
        this.performanceMetrics.cacheHits++;
        const duration = Date.now() - startTime;
        this.logger.log(`✅ Cache HIT for user:${id} - ${duration}ms`);
        return cached;
      }

      this.performanceMetrics.cacheMisses++;
      this.performanceMetrics.dbQueries++;

      this.logger.debug(`❌ Cache MISS for user:${id} - querying database`);
      const dbStartTime = Date.now();
      const res = await this.db.query(
        `SELECT 
          u.id, u.full_name, u.email, u.mobile, u.role_id,
          r.name as role_name, r.permissions,
          u.legacy_user_flag, u.registration_source,
          u.mobile_verified, u.pan_number, u.device_id,
          u.last_login_at, u.login_count, u.created_at, u.updated_at
        FROM users u
        LEFT JOIN roles r ON u.role_id = r.id
        WHERE u.id=$1`,
        [id]
      );
      const dbDuration = Date.now() - dbStartTime;

      if (res.rows[0]) {
        const cacheStartTime = Date.now();
        await this.cache.set(cacheKey, res.rows[0], 60);
        const cacheDuration = Date.now() - cacheStartTime;

        const totalDuration = Date.now() - startTime;
        this.logger.log(
          `📊 Users.getById(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`
        );
      }

      return res.rows[0] || null;
    } catch (error) {
      this.logger.error(`Error in Users.getById(${id}):`, error);
      throw error;
    }
  }

  async update(
    id: number,
    data: {
      full_name?: string;
      email?: string;
      mobile?: string;
      password?: string;
      legacy_user_flag?: boolean;
    }
  ) {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    try {
      const updates: string[] = [];
      const params: any[] = [];
      let i = 1;

      if (data.full_name) {
        updates.push(`full_name=$${i++}`);
        params.push(data.full_name);
      }

      if (data.email) {
        updates.push(`email=$${i++}`);
        params.push(data.email);
      }

      if (data.mobile) {
        updates.push(`mobile=$${i++}`);
        params.push(data.mobile);
      }

      if (data.password) {
        const hashStartTime = Date.now();
        const hashed = await argon2.hash(data.password, {
          type: argon2.argon2id,
          memoryCost: 2048,
          timeCost: 2,
          parallelism: 1,
        });
        const hashDuration = Date.now() - hashStartTime;
        this.logger.debug(`🔐 Argon2 password hash time: ${hashDuration}ms`);
        updates.push(`password_hash=$${i++}`);
        params.push(hashed);
      }

      if (data.legacy_user_flag !== undefined) {
        updates.push(`legacy_user_flag=$${i++}`);
        params.push(data.legacy_user_flag);
      }

      if (updates.length === 0) {
        throw new BadRequestException("No fields to update");
      }

      params.push(id);

      const dbStartTime = Date.now();
      const res = await this.db.query(
        `UPDATE users SET ${updates.join(", ")}, updated_at=NOW() 
         WHERE id=$${i} 
         RETURNING id, full_name, email, mobile, role_id, legacy_user_flag, updated_at`,
        params
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await Promise.all([
        this.cache.del(`user:${id}`),
        this.cache.del("users:all"),
      ]);
      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.update(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`
      );

      return res.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        if (error.constraint === "users_email_key") {
          throw new ConflictException("Email already exists.");
        } else if (error.constraint === "users_mobile_key") {
          throw new ConflictException("Mobile number already exists.");
        }
      }

      this.logger.error(`Error in Users.update(${id}):`, error);
      throw new InternalServerErrorException("Failed to update user.");
    }
  }

  async assignRole(userId: number, roleId: number) {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    try {
      // Check if role exists
      const roleCheck = await this.db.query(
        `SELECT id, name FROM roles WHERE id = $1`,
        [roleId]
      );

      if (roleCheck.rows.length === 0) {
        throw new NotFoundException(`Role with ID ${roleId} not found`);
      }

      // Check if user exists
      const userCheck = await this.db.query(
        `SELECT id FROM users WHERE id = $1`,
        [userId]
      );

      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${userId} not found`);
      }

      // Update user role
      const dbStartTime = Date.now();
      const res = await this.db.query(
        `UPDATE users SET role_id = $1, updated_at = NOW() 
         WHERE id = $2 
         RETURNING id, full_name, email, role_id`,
        [roleId, userId]
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await Promise.all([
        this.cache.del(`user:${userId}`),
        this.cache.del("users:all"),
      ]);
      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.assignRole(${userId}, ${roleId}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`
      );

      return {
        ...res.rows[0],
        role_name: roleCheck.rows[0].name,
        message: "Role assigned successfully",
      };
    } catch (error: any) {
      this.logger.error(
        `Error in Users.assignRole(${userId}, ${roleId}):`,
        error
      );
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException("Failed to assign role");
    }
  }

  async markAsLegacy(userId: number) {
    return this.update(userId, { legacy_user_flag: true });
  }

  // Enable user login by setting password hash
  async enableUser(id: number, temporaryPassword?: string): Promise<any> {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    try {
      // Check if user exists
      const userCheck = await this.db.query(
        "SELECT id, full_name, email FROM users WHERE id = $1",
        [id]
      );

      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      // Generate a temporary password if not provided
      let password = temporaryPassword;
      if (!password) {
        password = Math.random().toString(36).slice(-8);
        this.logger.debug(
          `Generated temporary password for user ${id}: ${password}`
        );
      }

      // Hash the password
      const hashStartTime = Date.now();
      const hashedPassword = await argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 2048,
        timeCost: 2,
        parallelism: 1,
      });
      const hashDuration = Date.now() - hashStartTime;
      this.logger.debug(`🔐 Argon2 password hash time: ${hashDuration}ms`);

      // Update user with new password hash
      const dbStartTime = Date.now();
      const res = await this.db.query(
        `UPDATE users 
         SET password_hash = $1, updated_at = NOW() 
         WHERE id = $2 
         RETURNING id, full_name, email, role_id, created_at, updated_at`,
        [hashedPassword, id]
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await Promise.all([
        this.cache.del(`user:${id}`),
        this.cache.del("users:all"),
      ]);
      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.enableUser(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`
      );

      return {
        ...res.rows[0],
        temporaryPassword: temporaryPassword ? undefined : password,
        message: temporaryPassword
          ? "User enabled with provided password"
          : "User enabled with generated temporary password",
      };
    } catch (error: any) {
      this.logger.error(`Error in Users.enableUser(${id}):`, error);
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException("Failed to enable user");
    }
  }

  // Disable user login by clearing password hash
  async disableUser(id: number): Promise<any> {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    try {
      // Check if user exists
      const userCheck = await this.db.query(
        "SELECT id, full_name, email, role_id FROM users WHERE id = $1",
        [id]
      );

      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      const user = userCheck.rows[0];

      // Get role name to check if admin
      const roleCheck = await this.db.query(
        "SELECT name FROM roles WHERE id = $1",
        [user.role_id]
      );

      const roleName = roleCheck.rows[0]?.name;

      // Prevent disabling admin users for safety
      if (roleName === "admin") {
        throw new BadRequestException("Cannot disable admin users");
      }

      // Set password_hash to NULL to disable login
      const dbStartTime = Date.now();
      const res = await this.db.query(
        `UPDATE users 
         SET password_hash = NULL, updated_at = NOW() 
         WHERE id = $1 
         RETURNING id, full_name, email, role_id, created_at, updated_at`,
        [id]
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await Promise.all([
        this.cache.del(`user:${id}`),
        this.cache.del("users:all"),
      ]);
      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.disableUser(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`
      );

      return {
        ...res.rows[0],
        message: "User login disabled successfully",
      };
    } catch (error: any) {
      this.logger.error(`Error in Users.disableUser(${id}):`, error);
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      )
        throw error;
      throw new InternalServerErrorException("Failed to disable user");
    }
  }

  async delete(id: number) {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    const dbStartTime = Date.now();
    await this.db.query(`DELETE FROM users WHERE id=$1`, [id]);
    const dbDuration = Date.now() - dbStartTime;

    // Invalidate cache
    const cacheStartTime = Date.now();
    await Promise.all([
      this.cache.del(`user:${id}`),
      this.cache.del("users:all"),
    ]);
    const cacheDuration = Date.now() - cacheStartTime;

    const totalDuration = Date.now() - startTime;
    this.logger.log(
      `📊 Users.delete(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`
    );

    return { deleted: true };
  }

  // Enhanced health check methods
  async checkDatabaseConnection(): Promise<{
    status: string;
    responseTime: number;
  }> {
    const startTime = Date.now();
    try {
      await this.db.query("SELECT 1");
      const responseTime = Date.now() - startTime;
      return { status: "Connected", responseTime };
    } catch (error) {
      this.logger.error("Database health check failed:", error);
      return { status: "Disconnected", responseTime: Date.now() - startTime };
    }
  }

  async checkRedisConnection(): Promise<{
    status: string;
    responseTime: number;
  }> {
    const startTime = Date.now();
    try {
      await this.cache.set("healthcheck", "ok", 1);
      const result = await this.cache.get("healthcheck");
      const responseTime = Date.now() - startTime;
      return { status: result === "ok" ? "Connected" : "Error", responseTime };
    } catch (error) {
      this.logger.error("Redis health check failed:", error);
      return { status: "Disconnected", responseTime: Date.now() - startTime };
    }
  }

  // Performance metrics getter
  getPerformanceMetrics() {
    const hitRate =
      this.performanceMetrics.cacheHits /
        (this.performanceMetrics.cacheHits +
          this.performanceMetrics.cacheMisses) || 0;

    return {
      ...this.performanceMetrics,
      cacheHitRate: `${(hitRate * 100).toFixed(2)}%`,
      averageDbQueriesPerRequest:
        this.performanceMetrics.dbQueries /
          this.performanceMetrics.totalRequests || 0,
    };
  }
}
