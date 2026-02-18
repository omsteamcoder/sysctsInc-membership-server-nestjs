import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  Logger,
  BadRequestException,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import * as argon2 from "argon2";
import * as jwt from "jsonwebtoken";
import * as crypto from "crypto";
import { EmailService } from "../email/email.service";
import { RegisterDto } from "./dto/register.dto";
import { AuditLogsService } from "modules/audit-logs/audit-logs.service";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly emailService: EmailService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async login(email: string, password: string) {
    const startTime = Date.now();

    try {
      const dbStart = Date.now();
      const userQuery = await this.db.query(
        `SELECT
  u.id,
  u.name,
  u.email,
  u.password_hash,
  r.name AS role,
  r.permissions,
  u.mobile_verified,
  u.legacy_user_flag,
  u.login_count,
  (u.login_count > 0) AS has_logged_in
FROM users u
LEFT JOIN roles r ON r.id = u.role_id
WHERE u.email = $1
LIMIT 1;`,
        [email],
      );
      const dbDuration = Date.now() - dbStart;

      if (!userQuery.rows.length) {
        await argon2.verify(
          "$argon2id$v=19$m=2048,t=2,p=1$fakehashforsecurity$fakesalt",
          password,
        );
        throw new UnauthorizedException("Invalid credentials");
      }

      const user = userQuery.rows[0]; // ← FIX

      if (!user.has_logged_in) {
        await this.db.query(
          `UPDATE users
     SET last_login_at = NOW(),
         login_count = login_count + 1,
         legacy_user_flag = false
     WHERE id = $1`,
          [user.id],
        );
      }
      if (user.role === "student" && !user.email_verified) {
        throw new UnauthorizedException(
          "Please verify your email before logging in.",
        );
      }

      if (user.role === "student" && !user.password_hash) {
        throw new UnauthorizedException(
          "Your login will be activated once the admin assigns your first test.",
        );
      }

      const compareStart = Date.now();
      const valid = await argon2.verify(user.password_hash, password);
      const compareDuration = Date.now() - compareStart;

      if (!valid) {
        throw new UnauthorizedException("Invalid credentials");
      }

      const tokenStart = Date.now();
      const token = jwt.sign(
        { id: user.id, role: user.role },
        process.env.JWT_SECRET!,
        { expiresIn: "7d" },
      );
      const tokenDuration = Date.now() - tokenStart;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Auth.login() - DB: ${dbDuration}ms, Compare: ${compareDuration}ms, Token: ${tokenDuration}ms, Total: ${totalDuration}ms`,
      );

      return {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      };
    } catch (error) {
      this.logger.error(
        `Auth.login error: ${error instanceof Error ? error.message : error}`,
      );
      throw error;
    }
  }
  async register(dto: RegisterDto) {
    const { name, email, mobile, panNumber, password } = dto;

    await this.db.query("BEGIN");

    try {
      // 1️⃣ Check email
      const emailExists = await this.db.query(
        `SELECT 1 FROM users WHERE email = $1 LIMIT 1`,
        [email],
      );
      if (emailExists.rows.length) {
        throw new BadRequestException({
          field: "email",
          message: "Email is already registered",
        });
      }

      // 2️⃣ Check mobile
      const mobileExists = await this.db.query(
        `SELECT 1 FROM users WHERE mobile = $1 LIMIT 1`,
        [mobile],
      );
      if (mobileExists.rows.length) {
        throw new BadRequestException({
          field: "mobile",
          message: "Mobile number is already registered",
        });
      }

      // 3️⃣ Check PAN (optional)
      if (panNumber) {
        const panExists = await this.db.query(
          `SELECT 1 FROM users WHERE pan_number = $1 LIMIT 1`,
          [panNumber],
        );
        if (panExists.rows.length) {
          throw new BadRequestException({
            field: "panNumber",
            message: "PAN number is already linked to another account",
          });
        }
      }

      // 4️⃣ Hash password
      const passwordHash = await argon2.hash(password);

      // 5️⃣ Generate OTP
      const otp = Math.floor(100000 + Math.random() * 900000).toString();

      // 6️⃣ Insert user
      const userRes = await this.db.query(
        `
      INSERT INTO users (
        name, email, mobile, pan_number,
        password_hash, verification_token,
        verification_expires, role_id
      )
      VALUES (
        $1, $2, $3, $4, $5,
        $6, NOW() + INTERVAL '10 minutes',
        (SELECT id FROM roles WHERE name = 'user' LIMIT 1)
      )
      RETURNING id, name, email
      `,
        [name, email, mobile, panNumber ?? null, passwordHash, otp],
      );

      const userId = userRes.rows[0].id;

      // 7️⃣ Create profile
      await this.db.query(
        `INSERT INTO profile (user_id, created_at) VALUES ($1, NOW())`,
        [userId],
      );

      // 8️⃣ Send OTP
      await this.emailService.sendVerificationOtpEmailSys(email, name, otp);

      await this.db.query("COMMIT");

      return {
        success: true,
        message: "OTP sent to email for verification",
      };
    } catch (error) {
      await this.db.query("ROLLBACK");
      throw error;
    }
  }

  // NEW: Update PAN after verification
  async updatePan(email: string, panNumber: string) {
    // 1. Validate PAN uniqueness
    const exists = await this.db.query(
      `SELECT id FROM users WHERE pan_number = $1 AND email != $2`,
      [panNumber, email],
    );
    if (exists.rows.length) {
      throw new BadRequestException(
        "PAN number already registered to another user",
      );
    }

    // 2. Update the user
    const result = await this.db.query(
      `UPDATE users SET pan_number = $1 WHERE email = $2 RETURNING id`,
      [panNumber, email],
    );

    if (!result.rows.length) {
      throw new BadRequestException("User not found");
    }

    return { success: true, message: "PAN updated successfully" };
  }

  async verifyEmailOtp(email: string, token: string) {
    try {
      const user = await this.db.query(
        `SELECT id, name, verification_token, verification_expires FROM users WHERE email = $1`,
        [email],
      );

      if (!user.rows.length) {
        throw new BadRequestException("User not found");
      }

      const userData = user.rows[0];

      if (userData.verification_token !== token) {
        throw new BadRequestException("Invalid OTP");
      }

      if (new Date() > userData.verification_expires) {
        throw new BadRequestException("OTP has expired");
      }

      // 1. Mark email as verified and clear token
      await this.db.query(
        `UPDATE users SET email_verified = true, verification_token = NULL, verification_expires = NULL WHERE id = $1`,
        [userData.id],
      );

      // 2. TRIGGER THE SUCCESS EMAIL HERE
      // Using the existing sendWelcomeEmail as a 'Verified' confirmation
      await this.emailService.sendWelcomeEmailSys(email, userData.name);

      return { message: "Email verified successfully" };
    } catch (error) {
      this.logger.error(`Verification failed: ${error}`);
      throw error;
    }
  }

  async setPassword(userId: string, token: string, password: string) {
    const result = await this.db.query(
      `
    SELECT id
    FROM users
    WHERE id = $1
      AND password_setup_token = $2
      AND password_setup_expires > NOW()
    `,
      [userId, token],
    );

    if (!result.rows.length) {
      throw new BadRequestException("Invalid or expired password setup link");
    }

    const hashedPassword = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    await this.db.query(
      `
    UPDATE users
    SET password_hash = $1,
        password_setup_token = NULL,
        password_setup_expires = NULL,
        updated_at = NOW()
    WHERE id = $2
    `,
      [hashedPassword, userId],
    );

    return { message: "Password set successfully" };
  }

  async startRegistration(name: string, email: string) {
    const existing = await this.db.query(
      `SELECT id, email_verified FROM users WHERE email = $1`,
      [email],
    );

    // Already verified → block
    if (existing.rows.length && existing.rows[0].email_verified) {
      throw new BadRequestException("Email already registered");
    }

    // Exists but not verified → resend email
    if (existing.rows.length) {
      return this.resendVerification(email);
    }

    // ✅ Generate verification token ONLY (no password)
    const verificationToken = crypto.randomBytes(32).toString("hex");
    const verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // ✅ Insert WITHOUT password_hash
    const insert = await this.db.query(
      `
    INSERT INTO users (
      name,
      email,
      password_hash,
      email_verified,
      role_id,
      verification_token,
      verification_expires
    )
    VALUES (
      $1,
      $2,
      NULL,
      false,
      (SELECT id FROM roles WHERE name = 'user' LIMIT 1),
      $3,
      $4
    )
    RETURNING id
    `,
      [name, email, verificationToken, verificationExpires],
    );

    // ✅ Send verification email
    await this.emailService.sendVerificationEmailSys(
      email,
      name,
      verificationToken,
    );

    return { message: "Verification email sent" };
  }

  async resendVerification(email: string) {
    try {
      const user = await this.db.query(
        `SELECT id, name,email, email_verified FROM users WHERE email = $1`,
        [email],
      );
      console.log(user, email);

      if (!user.rows.length) {
        // Don't reveal if email exists for security
        return {
          message: "If the email exists, a verification link has been sent",
        };
      }

      const userData = user.rows[0];

      if (userData.email_verified) {
        throw new BadRequestException("Email is already verified");
      }

      // Generate new verification token
      const verificationToken = crypto.randomBytes(32).toString("hex");
      const verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

      await this.db.query(
        `UPDATE users SET verification_token = $1, verification_expires = $2 WHERE id = $3`,
        [verificationToken, verificationExpires, userData.id],
      );

      // Send verification email
      this.emailService
        .sendVerificationEmailSys(
          userData?.email,
          userData.name,
          verificationToken,
        )
        .catch((err) =>
          this.logger.warn(`Failed to send verification email: ${err.message}`),
        );

      return { message: "Verification email sent successfully" };
    } catch (error) {
      if (error instanceof Error) {
        this.logger.error(`Resend email error: ${error.message}`);
      } else {
        this.logger.error(`Resend email error: ${String(error)}`);
      }
      throw error;
    }
  }
  async getUserStatus(email: string) {
    const user = await this.db.query(
      `
    SELECT 
      u.id,
      u.name,
      u.email,
      r.name AS role,
      u.email_verified,
      u.password_hash,
      u.created_at,
      u.updated_at
    FROM users u
    LEFT JOIN roles r ON r.id = u.role_id
    WHERE u.email = $1
    LIMIT 1
    `,
      [email],
    );

    if (!user.rows.length) {
      throw new BadRequestException("User not found");
    }

    const userData = user.rows[0];

    const adminApproved =
      userData.role === "admin" ? true : !!userData.password_hash;

    return {
      email: userData.email,
      name: userData.name,
      email_verified: userData.email_verified,
      admin_approved: adminApproved,
      has_password: !!userData.password_hash,
      role: userData.role,
      created_at: userData.created_at,
      updated_at: userData.updated_at,
    };
  }

  async forgotPassword(email: string) {
    try {
      // 1️⃣ Check if user exists
      const user = await this.db.query(
        `SELECT id, name, email, password_hash FROM users WHERE email = $1`,
        [email],
      );

      if (!user.rows.length) {
        throw new BadRequestException(
          "No account found with this email address.",
        );
      }

      const userData = user.rows[0];

      // 2️⃣ Check if password is created
      if (!userData.password_hash) {
        throw new UnauthorizedException(
          "Your account is not fully activated yet. Please contact administrator.",
        );
      }

      // 3️⃣ Generate reset token
      const resetToken = crypto.randomBytes(32).toString("hex");
      const resetTokenExpires = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

      await this.db.query(
        `UPDATE users 
       SET reset_token = $1, reset_token_expires = $2 
       WHERE id = $3`,
        [resetToken, resetTokenExpires, userData.id],
      );

      // 4️⃣ Send reset email
      await this.emailService.sendPasswordResetEmailSys(
        userData.email,
        userData.name,
        resetToken,
      );

      // 5️⃣ Success response
      return {
        success: true,
        message: `Password reset link has been sent to ${userData.email}`,
      };
    } catch (error) {
      this.logger.error(
        `Forgot password error: ${
          error instanceof Error ? error.message : error
        }`,
      );

      throw error; // Let NestJS handle HTTP response
    }
  }

  async resetPassword(token: string, newPassword: string) {
    try {
      // 1️⃣ Find user by reset token
      const result = await this.db.query(
        `SELECT id, password_hash, reset_token_expires 
       FROM users 
       WHERE reset_token = $1`,
        [token],
      );

      if (!result.rows.length) {
        throw new BadRequestException("Invalid reset token");
      }

      const user = result.rows[0];

      // 2️⃣ Check password is set
      if (!user.password_hash) {
        throw new UnauthorizedException(
          "Password is not set yet. Please wait for admin to assign it.",
        );
      }

      // 3️⃣ Check token expiry
      if (!user.reset_token_expires || new Date() > user.reset_token_expires) {
        throw new BadRequestException("Reset token has expired");
      }

      // 4️⃣ Hash new password
      const hashedPassword = await argon2.hash(newPassword, {
        type: argon2.argon2id,
        memoryCost: 2048,
        timeCost: 1,
        parallelism: 1,
        hashLength: 32,
      });

      // 5️⃣ Update password and clear reset token
      await this.db.query(
        `UPDATE users 
       SET password_hash = $1, reset_token = NULL, reset_token_expires = NULL 
       WHERE id = $2`,
        [hashedPassword, user.id],
      );

      return { message: "Password reset successfully" };
    } catch (error) {
      this.logger.error(
        `Password reset error: ${error instanceof Error ? error.message : error}`,
      );
      throw error;
    }
  }
  async changePassword(
    userId: number,
    oldPassword: string,
    newPassword: string,
  ) {
    // 1️⃣ Validate session
    const userResult = await this.db.query(
      `SELECT id, password_hash, active_session_id FROM users WHERE id = $1`,
      [userId],
    );

    if (!userResult.rows.length)
      throw new UnauthorizedException("User not found");
    const user = userResult.rows[0];

    // if (user.active_session_id !== sessionId) {
    //   throw new UnauthorizedException('Session invalid or expired');
    // }

    // 2️⃣ Verify old password
    const valid = await argon2.verify(user.password_hash, oldPassword);
    if (!valid) throw new BadRequestException("Current password is incorrect");

    // 3️⃣ Hash new password
    const hashedPassword = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 2048,
      timeCost: 1,
      parallelism: 1,
      hashLength: 32,
    });

    // 4️⃣ Update password
    await this.db.query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
      [hashedPassword, userId],
    );

    return { message: "Password changed successfully" };
  }
}
