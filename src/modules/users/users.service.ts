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
import { ProfileService } from "../profile/profile.service"; // Ensure correct path
import { EmailService } from "../email/email.service";
import * as crypto from "crypto";
import * as argon2 from "argon2";
import * as ExcelJS from "exceljs";
import { Readable } from "stream";
const LIST_TTL = 60;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private performanceMetrics = {
    dbQueries: 0,
    cacheHits: 0,
    cacheMisses: 0,
    totalRequests: 0,
  };
  private async invalidateUsersCache(userId?: number) {
    await this.cache.delPattern("users:*");
    if (userId !== undefined) {
      await this.cache.del(`user:${userId}`);
    }
  }
  private generateRandomPassword(): string {
    return crypto.randomBytes(8).toString("hex");
  }
  private generatePasswordSetupToken() {
    return crypto.randomUUID();
  }
  private generateIndividualNo(): string {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    const rand = Math.floor(100000 + Math.random() * 900000);

    return `SYS${dd}${mm}${yyyy}${rand}`;
  }
  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
    private readonly profileService: ProfileService,
    private readonly emailService: EmailService,
  ) {}

  async getAll(
    query: { role?: string; legacy_user?: boolean; search?: string } = {},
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

      let sql = `
  SELECT
    u.*,          -- ALL columns from users table
    r.name AS role_name,
    r.permissions,
    CASE WHEN u.password_hash IS NOT NULL AND LENGTH(TRIM(u.password_hash)) > 0 THEN true ELSE false END AS has_password
  FROM users u
  LEFT JOIN roles r ON u.role_id = r.id
  WHERE u.deleted_at IS NULL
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
        u.name ILIKE $${paramCount} OR 
        u.email ILIKE $${paramCount} OR 
        u.mobile ILIKE $${paramCount}
      )`;
        params.push(`%${query.search}%`);
        paramCount++;
      }

      sql += ` ORDER BY u.created_at DESC`;

      const res = await this.db.query(sql, params);
      const dbDuration = Date.now() - dbStartTime;

      const transformedRows = res.rows.map((row) => ({
        ...row,
        can_login: row.has_password,
      }));

      // Cache the transformed data
      const cacheStartTime = Date.now();
      await this.cache.set(cacheKey, transformedRows, LIST_TTL);
      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.getAll() - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`,
      );

      return transformedRows;
    } catch (error) {
      this.logger.error("Error in Users.getAll():", error);
      throw error;
    }
  }

  async sendLegacyLogin(userId: number, adminId: number) {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    // 1️⃣ Fetch user
    const res = await this.db.query(
      `SELECT id, name, email, legacy_user_flag
     FROM users
     WHERE id = $1`,
      [userId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException("User not found");
    }

    const user = res.rows[0];

    if (!user.legacy_user_flag) {
      throw new BadRequestException("User is not marked as legacy");
    }

    // 2️⃣ Generate password + setup token
    const temporaryPassword = this.generateRandomPassword();
    const setupToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

    // 3️⃣ Hash password (argon2id – SAME CONFIG)
    const hashStart = Date.now();
    const hashedPassword = await argon2.hash(temporaryPassword, {
      type: argon2.argon2id,
      memoryCost: 2048,
      timeCost: 2,
      parallelism: 1,
    });
    this.logger.debug(
      `🔐 Legacy password hash time: ${Date.now() - hashStart}ms`,
    );

    // 4️⃣ Update user
    const dbStart = Date.now();
    await this.db.query(
      `UPDATE users
   SET password_hash = $1,
       password_setup_token = NULL,
       password_setup_expires = NULL,
       updated_at = NOW()
   WHERE id = $2`,
      [hashedPassword, userId],
    );

    // 5️⃣ Send email via EXISTING queue method
    const loginUrl = `${process.env.FRONTEND_URLS?.split(",")[0]}/login`;

    await this.emailService.sendLoginCredentialsEmailSys(
      user.email,
      user.name,
      temporaryPassword,
      loginUrl,
    );

    await this.db.query(
      `INSERT INTO audit_logs (admin_id, action, target_user_id, details, created_at)
   VALUES ($1, $2, $3, $4, NOW())`,
      [
        adminId,
        "SEND_LEGACY_LOGIN",
        userId,
        JSON.stringify({
          reason: "Legacy user login credentials sent",
          via: "admin",
        }),
      ],
    );

    // 7️⃣ Cache cleanup
    await this.invalidateUsersCache(userId);

    this.logger.log(
      `📧 Legacy login email sent to ${user.email} (${Date.now() - startTime}ms)`,
    );

    return { success: true };
  }

  async create(data: {
    name: string;
    email: string;
    mobile?: string;
    password: string;
    role_id?: number;
    legacy_user_flag?: boolean;
    registration_source?: string;
    referral_code?: string;
  }) {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    // BEGIN TRANSACTION
    await this.db.query("BEGIN");

    try {
      // 1️⃣ Check if email exists
      const existingEmail = await this.db.query(
        `SELECT 1 FROM users WHERE email = $1 LIMIT 1`,
        [data.email],
      );
      if (existingEmail.rows.length > 0) {
        throw new ConflictException("Email already exists.");
      }
      const mobile =
        data.mobile && data.mobile.trim() !== "" ? data.mobile.trim() : null;
      // 2️⃣ Check if mobile exists
      if (mobile) {
        const existingMobile = await this.db.query(
          `SELECT 1 FROM users WHERE mobile = $1 LIMIT 1`,
          [mobile],
        );
        if (existingMobile.rows.length > 0) {
          throw new ConflictException("Mobile number already exists.");
        }
      }

      // 3️⃣ Hash password
      const hashStartTime = Date.now();
      const hashedPassword = await argon2.hash(data.password, {
        type: argon2.argon2id,
        memoryCost: 2048,
        timeCost: 2,
        parallelism: 1,
      });
      this.logger.debug(
        `🔐 Argon2 password hash time: ${Date.now() - hashStartTime}ms`,
      );

      // 4️⃣ Resolve role
      let roleId = data.role_id;
      if (!roleId) {
        const defaultRole = await this.db.query(
          `SELECT id FROM roles WHERE name = 'user' LIMIT 1`,
        );
        roleId = defaultRole.rows[0]?.id || 3;
      }
      const individualNo = this.generateIndividualNo();

      // 5️⃣ Insert user
      const dbStartTime = Date.now();
      const userRes = await this.db.query(
        `INSERT INTO users (
    name,
    email,
    mobile,
    password_hash,
    role_id,
    legacy_user_flag,
    registration_source,
    referral_code,
    individual_no,
    created_at
  )
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
  RETURNING
    id,
    name,
    email,
    mobile,
    role_id,
    referral_code,
    individual_no,
    legacy_user_flag,
    created_at`,
        [
          data.name,
          data.email,
          mobile, // ✅ FIXED
          hashedPassword,
          roleId,
          data.legacy_user_flag ?? false,
          data.registration_source ?? "web",
          data.referral_code ?? null,
          individualNo,
        ],
      );

      const user = userRes.rows[0];

      // 🔥 6️⃣ CREATE PROFILE ROW (THIS WAS MISSING)
      await this.db.query(
        `INSERT INTO profile (user_id, created_at)
       VALUES ($1, NOW())`,
        [user.id],
      );

      // 7️⃣ COMMIT TRANSACTION
      await this.db.query("COMMIT");

      // 8️⃣ Cache cleanup
      const cacheStartTime = Date.now();
      await this.cache.delPattern("users:*");
      await this.cache.del(`full_profile:${user.id}`);
      await this.cache.del(`user_profile:${user.id}`);
      const cacheDuration = Date.now() - cacheStartTime;

      this.logger.log(
        `📊 Users.create() - DB: ${
          Date.now() - dbStartTime
        }ms, Cache: ${cacheDuration}ms, Total: ${Date.now() - startTime}ms`,
      );

      return user;
    }  catch (error: any) {
  // 🔁 Always rollback
  await this.db.query("ROLLBACK");

  // ✅ If it's already a Nest HTTP exception, rethrow it
  if (error instanceof ConflictException) {
    throw error;
  }

  // ✅ Handle Postgres unique constraint violations
  if (error.code === "23505") {
    if (error.constraint === "users_email_key") {
      throw new ConflictException("Email already exists.");
    }
    if (error.constraint === "users_mobile_key") {
      throw new ConflictException("Mobile number already exists.");
    }
    if (error.constraint === "users_individual_no_key") {
      throw new InternalServerErrorException(
        "User ID generation conflict, please retry.",
      );
    }
  }

  // ❌ Log original error (but do not expose it)
  this.logger.error("Error in Users.create():", error);

  // ❌ Only now throw 500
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
  u.id, u.name, u.email, u.mobile, u.role_id,
  r.name as role_name, r.permissions,
  u.legacy_user_flag, u.registration_source,
  u.mobile_verified, u.pan_number, u.device_id,
  u.last_login_at, u.login_count, u.created_at, u.updated_at,
  CASE 
    WHEN u.password_hash IS NOT NULL AND LENGTH(TRIM(u.password_hash)) > 0 
    THEN true 
    ELSE false 
  END AS can_login
FROM users u
LEFT JOIN roles r ON u.role_id = r.id
WHERE u.id = $1
`,
        [id],
      );
      const dbDuration = Date.now() - dbStartTime;

      if (res.rows[0]) {
        const cacheStartTime = Date.now();
        await this.cache.set(cacheKey, res.rows[0], LIST_TTL);
        const cacheDuration = Date.now() - cacheStartTime;

        const totalDuration = Date.now() - startTime;
        this.logger.log(
          `📊 Users.getById(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`,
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
      name?: string;
      email?: string;
      mobile?: string;
      password?: string;
      legacy_user_flag?: boolean;
    },
  ) {
    this.performanceMetrics.totalRequests++;
    const startTime = Date.now();

    try {
      const updates: string[] = [];
      const params: any[] = [];
      let i = 1;

      if (data.name) {
        updates.push(`name=$${i++}`);
        params.push(data.name);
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
         RETURNING id, name, email, mobile, role_id, legacy_user_flag, updated_at`,
        params,
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await this.invalidateUsersCache(id);

      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.update(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`,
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
        [roleId],
      );

      if (roleCheck.rows.length === 0) {
        throw new NotFoundException(`Role with ID ${roleId} not found`);
      }

      // Check if user exists
      const userCheck = await this.db.query(
        `SELECT id FROM users WHERE id = $1`,
        [userId],
      );

      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${userId} not found`);
      }

      // Update user role
      const dbStartTime = Date.now();
      const res = await this.db.query(
        `UPDATE users SET role_id = $1, updated_at = NOW() 
         WHERE id = $2 
         RETURNING id, name, email, role_id`,
        [roleId, userId],
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await this.invalidateUsersCache(userId);

      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.assignRole(${userId}, ${roleId}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`,
      );

      return {
        ...res.rows[0],
        role_name: roleCheck.rows[0].name,
        message: "Role assigned successfully",
      };
    } catch (error: any) {
      this.logger.error(
        `Error in Users.assignRole(${userId}, ${roleId}):`,
        error,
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
        "SELECT id, name, email FROM users WHERE id = $1",
        [id],
      );

      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      // Generate a temporary password if not provided
      let password = temporaryPassword;
      if (!password) {
        password = Math.random().toString(36).slice(-8);
        this.logger.debug(
          `Generated temporary password for user ${id}: ${password}`,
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
         RETURNING id, name, email, role_id, created_at, updated_at`,
        [hashedPassword, id],
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await this.invalidateUsersCache(id);

      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.enableUser(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`,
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
        "SELECT id, name, email, role_id FROM users WHERE id = $1",
        [id],
      );

      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      const user = userCheck.rows[0];

      // Get role name to check if admin
      const roleCheck = await this.db.query(
        "SELECT name FROM roles WHERE id = $1",
        [user.role_id],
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
         RETURNING id, name, email, role_id, created_at, updated_at`,
        [id],
      );
      const dbDuration = Date.now() - dbStartTime;

      // Invalidate cache
      const cacheStartTime = Date.now();
      await this.invalidateUsersCache(id);

      const cacheDuration = Date.now() - cacheStartTime;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Users.disableUser(${id}) - DB: ${dbDuration}ms, Cache: ${cacheDuration}ms, Total: ${totalDuration}ms`,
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

    await this.db.query("BEGIN");

    try {
      // Prevent deleting admin
      const roleCheck = await this.db.query(
        `SELECT r.name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1`,
        [id],
      );

      if (roleCheck.rows[0]?.name === "admin") {
        throw new BadRequestException("Cannot delete admin users");
      }

      // Soft-delete user instead of hard delete
      await this.db.query(
        `UPDATE users
       SET legacy_user_flag = TRUE,
           is_active = FALSE,
           updated_at = NOW()
       WHERE id = $1`,
        [id],
      );

      // Optional: delete profile if you really want
      await this.db.query(`DELETE FROM profile WHERE user_id = $1`, [id]);

      await this.db.query("COMMIT");

      // Invalidate cache
      await this.invalidateUsersCache(id);

      this.logger.log(
        `🗑️ User ${id} soft-deleted in ${Date.now() - startTime}ms`,
      );

      return { deleted: true };
    } catch (error) {
      await this.db.query("ROLLBACK");
      this.logger.error(`Failed to delete user ${id}`, error);
      throw error;
    }
  }

  private async parseExcel(
    input: Buffer | Uint8Array | ArrayBuffer,
  ): Promise<any[]> {
    const workbook = new ExcelJS.Workbook();

    // Keep your existing normalization logic
    const data: Buffer | Uint8Array = Buffer.isBuffer(input)
      ? input
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);

    // FIX: Cast to 'any' or 'Buffer' to satisfy ExcelJS type definitions
    await workbook.xlsx.load(data as any);

    const worksheet = workbook.getWorksheet(1);
    if (!worksheet) {
      throw new Error(
        "The uploaded Excel file appears to be empty or invalid.",
      );
    }

    const results: any[] = [];

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber <= 2) return;

      const registrationDetails = row.getCell(2).text;
      const address = row.getCell(3).text;

      if (registrationDetails) {
        const details = this.parseRegistrationDetails(registrationDetails);
        results.push({
          ...details,
          address,
        });
      }
    });

    return results;
  }

  async processBulkUpload(buffer: Buffer | Uint8Array | ArrayBuffer) {
    const rawData = await this.parseExcel(buffer);

    interface ImportResult {
      email: string | null;
      status: string;
      detail: string;
    }

    const results: ImportResult[] = [];

    // 3. Define the shape of our 'row' to fix "Type Unknown" errors
    for (const row of rawData as any[]) {
      try {
        const email = row.email?.toLowerCase().trim();
        const mobile = row.mobile?.trim();
        const address = row.address;

        if (!email) {
          throw new Error(
            "Email could not be parsed from registration details",
          );
        }

        const existing = await this.db.query(
          "SELECT id, email FROM users WHERE email = $1 OR mobile = $2",
          [email, mobile],
        );

        if (existing.rows.length > 0) {
          const userId = existing.rows[0].id;
          // Merge Logic
          await this.db.query(
            `UPDATE profile SET address = $1, city = $2, pincode = $3, updated_at = NOW() WHERE user_id = $4`,
            [address, row.city, row.pincode, userId],
          );
          results.push({ email, status: "Merged", detail: "Profile updated" });
        } else {
          // Create Logic
          const tempPassword = this.generateRandomPassword();
          const newUser = await this.create({
            name: row.name,
            email: email,
            mobile: mobile,
            password: tempPassword,
            legacy_user_flag: true,
            registration_source: "bulk_import",
          });

          await this.db.query(
            `UPDATE profile SET address = $1, city = $2, pincode = $3 WHERE user_id = $4`,
            [address, row.city, row.pincode, newUser.id],
          );

          // await this.emailService.sendPasswordSetupEmail(
          //   email,
          //   tempPassword,
          //   `${process.env.FRONTEND_URLS?.split(",")[0]}/login`,
          // );

          results.push({ email, status: "Created", detail: "Email sent" });
        }
      } catch (err: any) {
        results.push({
          email: row.email || "Unknown",
          status: "Error",
          detail: err.message,
        });
      }
    }

    await this.invalidateUsersCache();
    return results;
  }
  private parseRegistrationDetails(str: string) {
    // Add a guard clause to prevent the 'split' error
    if (!str || typeof str !== "string") {
      return {
        name: "Unknown",
        email: null,
        mobile: null,
        city: null,
        pincode: null,
      };
    }

    const parts = str.split(/\s{2,}/);
    const map: any = {};
    parts.forEach((p) => {
      if (!p.includes(":")) return;
      const [key, val] = p.split(":").map((s) => s.trim());
      if (key === "Email Id") map.email = val;
      if (key === "Mobile No") map.mobile = val;
      if (key === "Name") map.name = val;
      if (key === "City") map.city = val;
      if (key === "Pincode") map.pincode = val;
    });
    return map;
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
  async getDeletedUsers() {
    const res = await this.db.query(`
    SELECT
      u.id,
      u.name,
      u.email,
      u.deleted_at,
      p.id AS profile_id
    FROM users u
    LEFT JOIN profile p ON p.user_id = u.id
    WHERE u.deleted_at IS NOT NULL
    ORDER BY u.deleted_at DESC
  `);

    return res.rows;
  }
  async hardDeleteUser(userId: number) {
    await this.db.query("BEGIN");

    try {
      await this.db.query(`DELETE FROM profile WHERE user_id = $1`, [userId]);
      await this.db.query(`DELETE FROM users WHERE id = $1`, [userId]);

      await this.db.query("COMMIT");

      await this.cache.delPattern("profiles:*");
      await this.cache.delPattern("users:*");
    } catch (e) {
      await this.db.query("ROLLBACK");
      throw e;
    }
  }

  async restoreUser(userId: number) {
    await this.db.query(
      `UPDATE users SET deleted_at = NULL, is_active = true WHERE id = $1`,
      [userId],
    );

    await this.cache.delPattern("profiles:*");
  }

  async softDeleteUser(userId: number, adminId: number) {
    const res = await this.db.query(
      `UPDATE users
     SET deleted_at = NOW(), is_active = false
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id`,
      [userId],
    );

    if (!res.rowCount) {
      throw new NotFoundException("User not found or already deleted");
    }

    await this.cache.delPattern("profiles:*");
    await this.cache.delPattern("users:*");

    return { success: true };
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
