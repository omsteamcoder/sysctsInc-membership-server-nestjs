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

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly emailService: EmailService
  ) {}

  async register(
    name: string,
    email: string,
    role = "student",
    fullName?: string,
    parentName?: string,
    gender?: string,
    dob?: string,
    mobile?: string,
    studyingClass?: string,
    school?: string,
    board?: string,
    district?: string
  ) {
    const startTime = Date.now();

    try {
      // Check if user exists
      const existingUser = await this.db.query(
        `SELECT 1 FROM users WHERE email = $1 LIMIT 1`,
        [email]
      );

      if (existingUser.rows.length > 0) {
        throw new ConflictException("Email already exists");
      }
      // Check if mobile already exists
      if (mobile) {
        const existingMobile = await this.db.query(
          `SELECT 1 FROM student_profiles WHERE contact_number = $1 LIMIT 1`,
          [mobile]
        );

        if (existingMobile.rows.length > 0) {
          throw new ConflictException("Mobile number already exists");
        }
      }

      // Generate verification token
      const verificationToken = crypto.randomBytes(32).toString("hex");
      const verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

      // Create user WITHOUT password
      const result = await this.db.query(
        `INSERT INTO users (name, email, password_hash, role, verification_token, verification_expires) 
       VALUES ($1, $2, NULL, $3, $4, $5)
       RETURNING id, name, email, role`,
        [name, email, role, verificationToken, verificationExpires]
      );

      const newUser = result.rows[0];

      // Create student profile
      if (role === "student" && fullName) {
        await this.db.query(
          `INSERT INTO student_profiles (
          student_id, first_name, last_name, date_of_birth, gender,
          contact_number, parent_guardian_name, school_name, board, class_name, district
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            newUser.id,
            fullName.split(" ")[0] || fullName,
            fullName.split(" ").slice(1).join(" "),
            dob ? new Date(dob) : null,
            gender,
            mobile,
            parentName,
            school,
            board,
            studyingClass,
            district,
          ]
        );
      }

      // Send verification email
      this.emailService
        .sendVerificationEmail(email, name, verificationToken)
        .catch((err) =>
          this.logger.warn(`Failed to send verification email: ${err.message}`)
        );

      return {
        message:
          "Registration successful. Please check your email to verify your account.",
        user: newUser,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Auth.register error: ${msg}`);
      throw error;
    }
  }

  async login(email: string, password: string) {
    const startTime = Date.now();

    try {
      const dbStart = Date.now();
      const userQuery = await this.db.query(
        `SELECT id, name, email, role, password_hash, email_verified, has_logged_in
       FROM users 
       WHERE email=$1 
       LIMIT 1`,
        [email]
      );
      const dbDuration = Date.now() - dbStart;

      if (!userQuery.rows.length) {
        await argon2.verify(
          "$argon2id$v=19$m=2048,t=2,p=1$fakehashforsecurity$fakesalt",
          password
        );
        throw new UnauthorizedException("Invalid credentials");
      }

      const user = userQuery.rows[0]; // ← FIX

      // Mark first-login
      if (!user.has_logged_in) {
        await this.db.query(
          `UPDATE users SET has_logged_in = true WHERE id = $1`,
          [user.id]
        );
        user.has_logged_in = true;
      }

      if (user.role === "student" && !user.email_verified) {
        throw new UnauthorizedException(
          "Please verify your email before logging in."
        );
      }

      if (user.role === "student" && !user.password_hash) {
        throw new UnauthorizedException(
          "Your login will be activated once the admin assigns your first test."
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
        { expiresIn: "7d" }
      );
      const tokenDuration = Date.now() - tokenStart;

      const totalDuration = Date.now() - startTime;
      this.logger.log(
        `📊 Auth.login() - DB: ${dbDuration}ms, Compare: ${compareDuration}ms, Token: ${tokenDuration}ms, Total: ${totalDuration}ms`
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
        `Auth.login error: ${error instanceof Error ? error.message : error}`
      );
      throw error;
    }
  }

  async verifyEmail(token: string) {
    try {
      // 1. First check if any user has this token
      const result = await this.db.query(
        `SELECT id, email_verified, verification_expires FROM users WHERE verification_token = $1`,
        [token]
      );

      // 2. Token not found → immediately throw error
      if (!result.rows.length) {
        throw new BadRequestException("Invalid or expired verification link");
      }

      const user = result.rows[0];

      // 3. If user is already verified
      if (user.email_verified) {
        // Clear the verification token if it still exists
        await this.db.query(
          `UPDATE users SET verification_token = NULL, verification_expires = NULL WHERE id = $1`,
          [user.id]
        );
        return {
          message: "Email already verified",
        };
      }

      // 4. Token exists but expired
      if (new Date() > user.verification_expires) {
        throw new BadRequestException("Verification link has expired");
      }

      // 5. Mark as verified
      await this.db.query(
        `UPDATE users SET email_verified = true, verification_token = NULL, verification_expires = NULL WHERE id = $1`,
        [user.id]
      );

      return { message: "Email verified successfully" };
    } catch (error) {
      if (error instanceof Error) {
        this.logger.error(`Email verification error: ${error.message}`);
      } else {
        this.logger.error(`Email verification error: ${String(error)}`);
      }
      throw error;
    }
  }

  async resendVerification(email: string) {
    try {
      const user = await this.db.query(
        `SELECT id, name,email, email_verified FROM users WHERE email = $1`,
        [email]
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
        [verificationToken, verificationExpires, userData.id]
      );

      // Send verification email
      this.emailService
        .sendVerificationEmail(
          userData?.email,
          userData.name,
          verificationToken
        )
        .catch((err) =>
          this.logger.warn(`Failed to send verification email: ${err.message}`)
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
    try {
      const user = await this.db.query(
        `SELECT 
        id, 
        name, 
        email, 
        role, 
        email_verified, 
        password_hash,
        verification_token,
        verification_expires,
        created_at,
        updated_at
       FROM users WHERE email = $1 LIMIT 1`,
        [email]
      );

      if (!user.rows.length) {
        throw new BadRequestException("User not found");
      }

      const userData = user.rows[0];

      // Determine admin approval status based on password_hash presence
      // For students: if password_hash exists, admin has approved and set password
      // For admin: always considered approved
      const adminApproved =
        userData.role === "admin" ? true : !!userData.password_hash;

      // Check if verification token is expired
      const isVerificationExpired =
        userData.verification_expires &&
        new Date() > userData.verification_expires;

      return {
        email: userData.email,
        name: userData.name,
        email_verified: userData.email_verified,
        admin_approved: adminApproved,
        has_password: !!userData.password_hash,
        role: userData.role,
        is_verification_expired: isVerificationExpired,
        created_at: userData.created_at,
        updated_at: userData.updated_at,
      };
    } catch (error) {
      if (error instanceof Error) {
        this.logger.error(`Get user status error: ${error.message}`);
      } else {
        this.logger.error(`Get user status error: ${String(error)}`);
      }
      throw error;
    }
  }
  async forgotPassword(email: string) {
    try {
      const user = await this.db.query(
        `SELECT id, name, email, password_hash FROM users WHERE email = $1`,
        [email]
      );

      if (!user.rows.length) {
        return {
          message: "If the email exists, a password reset link has been sent",
        };
      }

      const userData = user.rows[0];

      // Block if password not yet created
      if (!userData.password_hash) {
        throw new UnauthorizedException(
          "Your password will be generated once the admin assigns your test.You cannot reset it untill."
        );
      }

      // Generate reset token
      const resetToken = crypto.randomBytes(32).toString("hex");
      const resetTokenExpires = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

      await this.db.query(
        `UPDATE users SET reset_token = $1, reset_token_expires = $2 WHERE id = $3`,
        [resetToken, resetTokenExpires, userData.id]
      );

      await this.emailService.sendPasswordResetEmail(
        userData.email,
        userData.name,
        resetToken
      );

      return { message: "Password reset link sent to your email" };
    } catch (error) {
      if (error instanceof Error) {
        this.logger.error(`Forgot password error: ${error.message}`);
      } else {
        this.logger.error(`Forgot password error: ${String(error)}`);
      }
      throw error;
    }
  }

  async resetPassword(token: string, newPassword: string) {
    try {
      const user = await this.db.query(
        `SELECT id,password_hash, reset_token_expires FROM users WHERE reset_token = $1`,
        [token]
      );

      if (!user.rows.length) {
        throw new BadRequestException("Invalid reset token");
      }

      const userData = user.rows[0];

      // Ensure student actually has a password
      if (!userData.password_hash) {
        throw new UnauthorizedException(
          "Password is not set yet. Please wait for admin to assign your test.You cannot reset it untill."
        );
      }

      // Check if token is expired
      if (new Date() > userData.reset_token_expires) {
        throw new BadRequestException("Reset token has expired");
      }

      // Hash new password
      const hashedPassword = await argon2.hash(newPassword, {
        type: argon2.argon2id,
        memoryCost: 2048,
        timeCost: 1,
        parallelism: 1,
        hashLength: 32,
      });

      // Update password and clear reset token
      await this.db.query(
        `UPDATE users SET password_hash = $1, reset_token = NULL, reset_token_expires = NULL WHERE id = $2`,
        [hashedPassword, userData.id]
      );

      return { message: "successfully" };
    } catch (error) {
      if (error instanceof Error) {
        this.logger.error(`Password reset error: ${error.message}`);
      } else {
        this.logger.error(`Password reset error: ${String(error)}`);
      }
      throw error;
    }
  }
}
