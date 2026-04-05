 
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
    CASE WHEN u.password_hash IS NOT NULL AND LENGTH(TRIM(u.password_hash)) > 0 THEN true ELSE false END AS has_password,
    -- Payment Information
    p.status AS payment_status,
    p.amount AS payment_amount,
    p.payment_method,
    p.created_at AS payment_date,
    -- Plan Information
    up.plan_id,
    up.service_type,
    up.start_date AS plan_start_date,
    up.end_date AS plan_end_date,
    up.is_active AS plan_active
  FROM users u
  LEFT JOIN roles r ON u.role_id = r.id
  -- Latest payment per user
  LEFT JOIN (
    SELECT DISTINCT ON (user_id) 
      user_id, 
      status, 
      amount, 
      payment_method, 
      created_at
    FROM payments 
    ORDER BY user_id, created_at DESC
  ) p ON u.id = p.user_id
  -- Active user plan
  LEFT JOIN user_plans up ON u.id = up.user_id AND up.is_active = true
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

      const transformedRows = res.rows.map((row) => {
        // Determine payment status for frontend
        let paymentStatus: string | null = null; // Explicitly type it as string | null
        if (row.payment_status) {
          // Map your database payment status to frontend statuses
          switch (row.payment_status.toLowerCase()) {
            case "completed":
            case "success":
            case "paid":
              paymentStatus = "completed";
              break;
            case "pending":
            case "processing":
              paymentStatus = "pending";
              break;
            case "overdue":
            case "failed":
            case "cancelled":
            case "expired":
              paymentStatus = "overdue";
              break;
            default:
              paymentStatus = row.payment_status.toLowerCase();
          }
        }

        return {
          ...row,
          can_login: row.has_password,
          payment_status: paymentStatus, // This will be string or null
          payment_amount: row.payment_amount,
          plan_name: row.plan_name,
          plan_active: row.plan_active,
          plan_validity: row.plan_end_date,
        };
      });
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
    } catch (error: any) {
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
  `
SELECT 
  u.*,
  r.name as role_name,
  r.permissions,

  CASE 
    WHEN u.password_hash IS NOT NULL AND LENGTH(TRIM(u.password_hash)) > 0 
    THEN true 
    ELSE false 
  END AS can_login,

  -- ✅ PLAN DATA
  up.plan_id,
  up.service_type AS membership_type,
  up.start_date,
  up.end_date AS plan_validity,
  up.is_active AS is_membership_active,

  -- ✅ RBA
  u.is_rba_member AS is_rba_active

FROM users u
LEFT JOIN roles r ON u.role_id = r.id
LEFT JOIN user_plans up 
  ON u.id = up.user_id AND up.is_active = true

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

    const data: Buffer | Uint8Array = Buffer.isBuffer(input)
      ? input
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);

    await workbook.xlsx.load(data as any);
    const worksheet = workbook.getWorksheet(1);

    if (!worksheet) {
      throw new Error(
        "The uploaded Excel file appears to be empty or invalid.",
      );
    }

    console.log("=== PARSING YOUR EXCEL FILE ===");
    console.log(`Total rows in worksheet: ${worksheet.rowCount}`);

    const results: any[] = [];
    const errors: string[] = [];

    worksheet.eachRow((row, rowNumber) => {
      // Skip header rows (row 1 is title, row 2 is headers)
      if (rowNumber <= 2) return;

      try {
        // Get data from Column C (index 3)
        const paymentDetailsCell = row.getCell(3);
        const paymentDetails = paymentDetailsCell?.text?.trim() || "";

        // Get status from Column D (index 4)
        const statusCell = row.getCell(4);
        const status = statusCell?.text?.trim() || "";

        console.log(`Row ${rowNumber}: C="${paymentDetails}", D="${status}"`);

        // Skip empty rows
        if (!paymentDetails) {
          console.log(`Row ${rowNumber}: Empty payment details, skipping`);
          return;
        }

        // Parse the comma-separated data from Column C
        const parsedData = this.parsePaymentDetails(paymentDetails);

        if (!parsedData.email) {
          errors.push(
            `Row ${rowNumber}: Could not extract email from: ${paymentDetails.substring(0, 50)}...`,
          );
          return;
        }

        if (!parsedData.name || parsedData.name === "Unknown") {
          // Use username or sys_id if name not found
          parsedData.name = parsedData.username || parsedData.sys_id || "User";
        }

        // Add to results
        results.push({
          ...parsedData,
          status: status,
          rowNumber,
          sourceRow: paymentDetails,
        });
      } catch (err: any) {
        errors.push(`Row ${rowNumber}: ${err.message}`);
        console.error(`Error in row ${rowNumber}:`, err);
      }
    });

    console.log(`\n=== PARSING COMPLETE ===`);
    console.log(`Valid rows parsed: ${results.length}`);
    console.log(`Errors: ${errors.length}`);

    if (results.length === 0) {
      throw new Error(
        `No valid user data found in the Excel file.\n` +
          `Please ensure Column C contains data in this format:\n` +
          `SYS1, username, email@example.com, 9876543210, Service Name`,
      );
    }

    // Show sample of parsed data
    if (results.length > 0) {
      console.log("\n=== SAMPLE PARSED DATA ===");
      results.slice(0, 3).forEach((result, index) => {
        console.log(`Sample ${index + 1}:`, {
          name: result.name,
          email: result.email,
          mobile: result.mobile,
          service: result.service_type,
        });
      });
    }

    return results;
  }

  private parsePaymentDetails(paymentDetails: string): any {
    // Default result
    const result = {
      sys_id: "",
      username: "",
      name: "Unknown",
      email: "",
      mobile: "",
      service_type: "",
      address: "", // Will use service_type as address
      city: "", // Can be derived or left empty
      pincode: "", // Can be derived or left empty
    };

    if (!paymentDetails) return result;

    // Split by comma and clean up
    const parts = paymentDetails.split(",").map((part) => part.trim());

    // Assign based on position (your format seems consistent)
    if (parts.length >= 1) result.sys_id = parts[0]; // e.g., "SYS1"
    if (parts.length >= 2) {
      result.username = parts[1];
      // Use username as name if it looks like a name (capitalized, no special chars)
      if (!parts[1].includes("@") && !parts[1].match(/^\d+$/)) {
        result.name = this.capitalizeName(parts[1]);
      }
    }
    if (parts.length >= 3) {
      const email = parts[2].trim();
      // Fix common email formatting issues
      if (email.includes("@") && email.includes(".")) {
        result.email = email.toLowerCase().replace(/\s+/g, "");
      }
    }
    if (parts.length >= 4) {
      // Extract just digits for mobile
      const mobileDigits = parts[3].replace(/\D/g, "");
      if (mobileDigits.length >= 8) {
        // Minimum reasonable phone length
        result.mobile = mobileDigits;
      }
    }
    if (parts.length >= 5) {
      result.service_type = parts[4];
      // Use service_type as address if it makes sense
      if (
        parts[4] &&
        !parts[4].includes("Coming Soon") &&
        parts[4] !== "Select Services"
      ) {
        result.address = parts[4];
      }
    }

    // If email wasn't in position 3, try to find it anywhere
    if (!result.email) {
      const emailMatch = paymentDetails.match(
        /[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,}/,
      );
      if (emailMatch) {
        result.email = emailMatch[0].toLowerCase().trim();
      }
    }

    // If mobile wasn't found, try to extract it
    if (!result.mobile) {
      const phoneRegex =
        /(\+\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/;
      const phoneMatch = paymentDetails.match(phoneRegex);
      if (phoneMatch) {
        result.mobile = phoneMatch[0].replace(/\D/g, "");
      }
    }

    // Try to extract a better name if we have email
    if ((!result.name || result.name === "Unknown") && result.email) {
      const emailPrefix = result.email.split("@")[0];
      if (emailPrefix && emailPrefix.length > 1) {
        result.name = this.capitalizeName(
          emailPrefix.replace(/[^a-zA-Z]/g, " "),
        );
      }
    }

    return result;
  }

  private capitalizeName(str: string): string {
    if (!str) return "User";
    return str
      .split(/[^a-zA-Z]+/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .filter((word) => word.length > 0)
      .join(" ");
  }

  async processBulkUpload(
    buffer: Buffer | Uint8Array | ArrayBuffer,
    mode: string = "safe",
  ) {
    const rawData = await this.parseExcel(buffer);
    interface ImportResult {
      email: string | null;
      status: string;
      detail: string;
      userId?: number;
      action:
        | "create"
        | "full_update"
        | "partial_update"
        | "validate"
        | "none"
        | "error";
    }

    const results: ImportResult[] = [];

    for (const row of rawData as any[]) {
      try {
        const email = row.email?.toLowerCase().trim();
        const mobile = row.mobile?.trim();
        const name = row.name;
        const serviceType = row.service_type;
        const address = row.address || serviceType; // Use service type as address if no address

        if (!email) {
          throw new Error("Email is required");
        }

        // Check if user exists
        const existing = await this.db.query(
          `SELECT u.id, u.email, u.mobile, u.name, 
                p.address as existing_address
         FROM users u
         LEFT JOIN profile p ON p.user_id = u.id
         WHERE u.email = $1 OR u.mobile = $2`,
          [email, mobile],
        );

        if (existing.rows.length > 0) {
          const existingUser = existing.rows[0];
          const userId = existingUser.id;

          // Handle based on mode
          switch (mode.toLowerCase()) {
            case "skip":
              results.push({
                email,
                status: "Skipped",
                detail: "User already exists, skipping as per mode",
                userId,
                action: "none",
              });
              break;

            case "safe":
              // Only update if profile doesn't have address data
              if (!existingUser.existing_address && address) {
                await this.db.query(
                  `UPDATE profile SET 
                  address = COALESCE($1, address), 
                  updated_at = NOW() 
                 WHERE user_id = $2`,
                  [address, userId],
                );
                results.push({
                  email,
                  status: "Updated",
                  detail: "Updated missing address data only",
                  userId,
                  action: "partial_update",
                });
              } else {
                results.push({
                  email,
                  status: "Skipped",
                  detail: "User already exists, no changes made",
                  userId,
                  action: "none",
                });
              }
              break;

            case "update":
              // Update user and profile
              await this.db.query(
                `UPDATE users SET 
                name = COALESCE($1, name),
                mobile = COALESCE($2, mobile),
                updated_at = NOW()
               WHERE id = $3`,
                [name, mobile, userId],
              );

              await this.db.query(
                `INSERT INTO profile (user_id, address, created_at, updated_at)
               VALUES ($1, $2, NOW(), NOW())
               ON CONFLICT (user_id) DO UPDATE SET
                 address = EXCLUDED.address,
                 updated_at = NOW()`,
                [userId, address],
              );

              results.push({
                email,
                status: "Updated",
                detail: "User and profile updated",
                userId,
                action: "full_update",
              });
              break;

            case "validate":
              results.push({
                email,
                status: "Exists",
                detail: "User exists, validation only mode",
                userId,
                action: "validate",
              });
              break;
          }
        } else {
          // CREATE NEW USER
          const tempPassword = this.generateRandomPassword();

          // Create user - this will automatically create a profile if your create method does that
          const newUser = await this.create({
            name: name,
            email: email,
            mobile: mobile,
            password: tempPassword,
            legacy_user_flag: true,
            registration_source: "bulk_import",
          });

          // Set user as inactive
          await this.db.query(
            `UPDATE users SET is_active = false WHERE id = $1`,
            [newUser.id],
          );

          // Check if profile already exists before trying to insert/update
          const existingProfile = await this.db.query(
            `SELECT id FROM profile WHERE user_id = $1`,
            [newUser.id],
          );

          if (existingProfile.rows.length === 0) {
            // Profile doesn't exist, create it
            await this.db.query(
              `INSERT INTO profile (user_id, address, created_at, updated_at) 
       VALUES ($1, $2, NOW(), NOW())`,
              [newUser.id, address || serviceType],
            );
          } else {
            // Profile exists, update it
            await this.db.query(
              `UPDATE profile SET 
        address = COALESCE($1, address),
        updated_at = NOW()
       WHERE user_id = $2`,
              [address || serviceType, newUser.id],
            );
          }

          // Optional: Send email notification
          // await this.emailService.sendPasswordSetupEmail(...);

          results.push({
            email,
            status: "Created",
            detail: "New user created and marked as inactive",
            userId: newUser.id,
            action: "create",
          });
        }
      } catch (err: any) {
        results.push({
          email: row.email || "Unknown",
          status: "Error",
          detail: err.message,
          action: "error",
        });
        console.error(`Error processing row:`, err);
      }
    }

    await this.invalidateUsersCache();

    const summary = this.generateImportSummary(results);

    return {
      results,
      summary,
      modeUsed: mode,
      timestamp: new Date().toISOString(),
    };
  }

  private async logBeforeUpdate(
    existingUser: any,
    newData: any,
    userId: number,
  ) {
    const changes: any = {};

    // Compare address fields
    if (existingUser.existing_address !== newData.address) {
      changes.address = {
        from: existingUser.existing_address,
        to: newData.address,
      };
    }

    if (existingUser.existing_city !== newData.city) {
      changes.city = {
        from: existingUser.existing_city,
        to: newData.city,
      };
    }

    if (existingUser.existing_pincode !== newData.pincode) {
      changes.pincode = {
        from: existingUser.existing_pincode,
        to: newData.pincode,
      };
    }

    // Log to audit_logs table if there are changes
    if (Object.keys(changes).length > 0) {
      await this.db.query(
        `INSERT INTO audit_logs (admin_id, user_id, action, details, created_at)
       VALUES ($1, $2, $3, $4, NOW())`,
        [
          ,
          /* current admin id from request */ userId,
          "BULK_IMPORT_UPDATE",
          JSON.stringify(changes),
        ],
      );
    }
  }
  async validateBulkImport(buffer: Buffer | Uint8Array | ArrayBuffer) {
    try {
      const rawData = await this.parseExcel(buffer);

      interface ValidationResult {
        rowData: any;
        exists: boolean;
        existingUser: any;
        actionsRequired: string;
      }

      const validationResults: ValidationResult[] = [];

      console.log(`Processing ${rawData.length} rows from Excel file`);

      // Process each row
      for (const row of rawData) {
        try {
          // Check if user exists by email OR mobile
          const existing = await this.db.query(
            `SELECT id, email, name, mobile FROM users 
           WHERE email = $1 OR mobile = $2`,
            [row.email, row.mobile],
          );

          validationResults.push({
            rowData: {
              name: row.name,
              email: row.email,
              mobile: row.mobile,
              serviceType: row.service_type,
              address: row.address,
            },
            exists: existing.rows.length > 0,
            existingUser: existing.rows[0] || null,
            actionsRequired:
              existing.rows.length > 0 ? "Update/Skip" : "Create",
          });

          // Small delay to avoid overwhelming DB
          await new Promise((resolve) => setTimeout(resolve, 10));
        } catch (error) {
          console.error(`Error checking row ${row.rowNumber}:`, error);
          // Continue with other rows
        }
      }

      const stats = {
        totalRows: rawData.length,
        validRows: validationResults.length,
        newUsers: validationResults.filter((v) => !v.exists).length,
        existingUsers: validationResults.filter((v) => v.exists).length,
        details: validationResults.slice(0, 50), // Limit to first 50 for preview
        recommendedMode:
          validationResults.filter((v) => v.exists).length > 0
            ? "safe"
            : "create",
        sampleData: rawData.slice(0, 3).map((r) => ({
          name: r.name,
          email: r.email,
          mobile: r.mobile,
          service: r.service_type,
        })),
      };

      console.log(
        `Validation complete: ${stats.newUsers} new, ${stats.existingUsers} existing users`,
      );

      return stats;
    } catch (error) {
      console.error("Bulk validation error:", error);

      // Return more helpful error message
      throw new Error(
        `Failed to process Excel file: ${error}\n\n` +
          "Please ensure your Excel file has the following columns:\n" +
          "A: S.No | B: Receipt Images | C: Payment Details | D: Status\n\n" +
          "Column C should contain comma-separated values:\n" +
          "SYS_ID, Username, Email, Mobile, Service_Type",
      );
    }
  }
  private generateImportSummary(results: any[]) {
    const summary = {
      total: results.length,
      created: results.filter((r) => r.status === "Created").length,
      updated: results.filter((r) => r.status === "Updated").length,
      skipped: results.filter((r) => r.status === "Skipped").length,
      errors: results.filter((r) => r.status === "Error").length,
      exists: results.filter((r) => r.status === "Exists").length,
    };

    return summary;
  }

  private parseRegistrationDetails(str: string) {
    const defaultResult = {
      name: "Unknown",
      email: null,
      mobile: null,
      city: null,
      pincode: null,
    };

    if (!str || typeof str !== "string" || str.trim() === "") {
      return defaultResult;
    }

    try {
      const map: any = {};

      // Multiple parsing strategies
      // Strategy 1: Split by colons and newlines
      const lines = str.split(/[\n\r]+/);

      lines.forEach((line) => {
        const trimmedLine = line.trim();
        if (!trimmedLine.includes(":")) return;

        const colonIndex = trimmedLine.indexOf(":");
        if (colonIndex === -1) return;

        const key = trimmedLine.substring(0, colonIndex).trim();
        const value = trimmedLine.substring(colonIndex + 1).trim();

        // Normalize key names
        const normalizedKey = key.toLowerCase().replace(/\s+/g, "_");

        if (normalizedKey.includes("email") || key === "Email Id") {
          map.email = this.normalizeEmail(value);
        } else if (normalizedKey.includes("mobile") || key === "Mobile No") {
          map.mobile = this.normalizePhone(value);
        } else if (normalizedKey.includes("name")) {
          map.name = value || "Unknown";
        } else if (normalizedKey.includes("city")) {
          map.city = value;
        } else if (
          normalizedKey.includes("pincode") ||
          normalizedKey.includes("zip")
        ) {
          map.pincode = value;
        }
      });

      // Strategy 2: If no structured data found, try to extract email and phone
      if (!map.email || !map.mobile) {
        // Extract email
        const emailMatch = str.match(/[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,}/);
        if (emailMatch) {
          map.email = this.normalizeEmail(emailMatch[0]);
        }

        // Extract phone (various formats)
        const phoneMatch = str.match(
          /(?:\+\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/,
        );
        if (phoneMatch) {
          map.mobile = this.normalizePhone(phoneMatch[0]);
        }

        // Extract name (first word before email/phone)
        if (!map.name || map.name === "Unknown") {
          const beforeSpecialChars = str.split(/[@+\d]/)[0]?.trim();
          if (beforeSpecialChars && beforeSpecialChars.length > 1) {
            map.name = beforeSpecialChars;
          }
        }
      }

      // Fallback to default values
      return {
        name: map.name || "Unknown",
        email: map.email || null,
        mobile: map.mobile || null,
        city: map.city || null,
        pincode: map.pincode || null,
      };
    } catch (error) {
      console.error("Error parsing registration details:", error);
      return defaultResult;
    }
  }

  // Add these helper methods
  private normalizeEmail(email: string): string | null {
    if (!email) return null;
    const normalized = email.toLowerCase().trim();
    // Basic email validation
    const emailRegex = /^[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(normalized) ? normalized : null;
  }

  private normalizePhone(phone: string): string | null {
    if (!phone) return null;
    // Remove all non-numeric characters
    const digits = phone.replace(/\D/g, "");
    // Return null if too short
    if (digits.length < 10) return null;
    // Take last 10 digits (for Indian numbers)
    return digits.slice(-10);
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
    // ✅ DELETE CHILD TABLES FIRST (IMPORTANT)

    await this.db.query(`DELETE FROM payments WHERE user_id = $1`, [userId]);

    await this.db.query(`DELETE FROM user_plans WHERE user_id = $1`, [userId]);

    await this.db.query(`DELETE FROM audit_logs WHERE target_user_id = $1`, [userId]);

    await this.db.query(`DELETE FROM profile WHERE user_id = $1`, [userId]);

    // ✅ THEN DELETE USER
    await this.db.query(`DELETE FROM users WHERE id = $1`, [userId]);

    await this.db.query("COMMIT");

    await this.cache.delPattern("profiles:*");
    await this.cache.delPattern("users:*");

    return { deleted: true };
  } catch (e) {
    console.error("HARD DELETE ERROR:", e); // 👈 ADD THIS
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
