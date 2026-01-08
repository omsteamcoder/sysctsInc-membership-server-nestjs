import { Processor, Process } from "@nestjs/bull";
import { Job } from "bull";
import { Injectable, Logger } from "@nestjs/common";
import * as nodemailer from "nodemailer";

@Injectable()
@Processor("emailQueue")
export class EmailProcessor {
  private readonly logger = new Logger(EmailProcessor.name);
  private transporter;

  constructor() {
    // Setup email transporter
    this.transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD,
      },
    });
  }

  @Process("sendWelcomeEmail")
  async handleWelcomeEmail(job: Job<{ email: string; name: string }>) {
    const startTime = Date.now();
    const { email, name } = job.data;

    try {
      await this.transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: email,
        subject: "Welcome to CF NEET!",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #2563eb;">Welcome to CF NEET, ${name}!</h1>
            <p>Thank you for registering with CF NEET - your premier coaching institute for NEET preparation.</p>
            <p>We're excited to help you achieve your medical career dreams!</p>
            <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="color: #059669;">Next Steps:</h3>
              <ul>
                <li>Complete your student profile</li>
                <li>Explore our course offerings</li>
                <li>Check your batch timing</li>
              </ul>
            </div>
            <p>Best regards,<br>CF NEET Team</p>
          </div>
        `,
      });

      const processingTime = Date.now() - startTime;
      this.logger.log(`Welcome email sent to ${email} in ${processingTime}ms`);

      return { success: true, email, processingTime };
    } catch (error) {
      this.logger.error(`Failed to send welcome email to ${email}:`, error);
      throw error;
    }
  }

  @Process("sendVerificationEmail")
  async handleVerificationEmail(
    job: Job<{ email: string; name: string; token: string }>
  ) {
    const startTime = Date.now();
    const { email, name, token } = job.data;

    try {
      const verificationUrl = `${
        process.env.FRONTEND_URLS?.split(",")[0]
      }/email-verify?token=${token}`;

      await this.transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: email,
        subject: "Verify Your Email - CF NEET",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #2563eb;">Email Verification</h1>
            <p>Hello <strong>${name}</strong>,</p>
            <p>Welcome to CF NEET! Please verify your email address to activate your account and access all features.</p>
            
            <div style="text-align: center; margin: 30px 0;">
              <a href="${verificationUrl}" 
                 style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
                Verify Email Address
              </a>
            </div>
            
            <p style="color: #6b7280; font-size: 14px;">
              This verification link will expire in <strong>24 hours</strong>.
            </p>
            
            <div style="background-color: #fef3cd; padding: 15px; border-radius: 6px; margin: 20px 0;">
              <p style="color: #92400e; margin: 0;">
                <strong>Note:</strong> If you didn't create an account with CF NEET, please ignore this email.
              </p>
            </div>
            
            <p>Best regards,<br><strong>CF NEET Team</strong></p>
          </div>
        `,
      });

      const processingTime = Date.now() - startTime;
      this.logger.log(
        `Verification email sent to ${email} in ${processingTime}ms`
      );

      return { success: true, email, processingTime };
    } catch (error) {
      this.logger.error(
        `Failed to send verification email to ${email}:`,
        error
      );
      throw error;
    }
  }

  @Process("sendPasswordResetEmail")
  async handlePasswordResetEmail(
    job: Job<{ email: string; name: string; token: string }>
  ) {
    const startTime = Date.now();
    const { email, name, token } = job.data;

    try {
      const resetUrl = `${
        process.env.FRONTEND_URLS?.split(",")[0]
      }/portal/reset-password?token=${token}`;

      await this.transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: email,
        subject: "Reset Your Password - CF NEET",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #dc2626;">Password Reset Request</h1>
            <p>Hello <strong>${name}</strong>,</p>
            <p>We received a request to reset your password for your CF NEET account.</p>
            
            <div style="text-align: center; margin: 30px 0;">
              <a href="${resetUrl}" 
                 style="background-color: #dc2626; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
                Reset Password
              </a>
            </div>
            
            <div style="background-color: #fef3cd; padding: 15px; border-radius: 6px; margin: 20px 0;">
              <p style="color: #92400e; margin: 0;">
                <strong>Important:</strong> This password reset link will expire in <strong>30 minutes</strong>.
              </p>
            </div>
            
            <p style="color: #6b7280; font-size: 14px;">
              If you didn't request a password reset, please ignore this email. Your account remains secure.
            </p>
            
            <p>Best regards,<br><strong>CF NEET Team</strong></p>
          </div>
        `,
      });

      const processingTime = Date.now() - startTime;
      this.logger.log(
        `Password reset email sent to ${email} in ${processingTime}ms`
      );

      return { success: true, email, processingTime };
    } catch (error) {
      this.logger.error(
        `Failed to send password reset email to ${email}:`,
        error
      );
      throw error;
    }
  }

  @Process("sendPasswordReset")
  async handlePasswordReset(job: Job<{ email: string; token: string }>) {
    const startTime = Date.now();
    const { email, token } = job.data;

    try {
      await this.transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: email,
        subject: "Password Reset Request - CF NEET",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #dc2626;">Password Reset</h1>
            <p>You requested a password reset for your CF NEET account.</p>
            <div style="background-color: #f3f4f6; padding: 15px; border-radius: 6px; margin: 20px 0;">
              <p style="text-align: center; font-family: monospace; font-size: 18px; font-weight: bold; color: #dc2626;">
                Reset Token: ${token}
              </p>
            </div>
            <p style="color: #6b7280; font-size: 14px;">
              This token will expire in 30 minutes. Use it to reset your password on our platform.
            </p>
            <p>If you didn't request this, please ignore this email.</p>
          </div>
        `,
      });

      const processingTime = Date.now() - startTime;
      this.logger.log(
        `Password reset email sent to ${email} in ${processingTime}ms`
      );

      return { success: true, processingTime };
    } catch (error) {
      this.logger.error(
        `Failed to send password reset email to ${email}:`,
        error
      );
      throw error;
    }
  }
  @Process("sendLoginCredentialsEmail")
  async handleLoginCredentialsEmail(job: Job) {
    const { email, name, password, loginUrl } = job.data;
    this.logger.debug(`Sending login credentials email to: ${email}`);
    this.logger.debug(`Email payload:`, { email, name, password, loginUrl });

    try {
      const info = await this.transporter.sendMail({
        from: `"NEET Portal" <${process.env.SMTP_FROM}>`,
        to: email,
        subject: "Your NEET Test Login Credentials",
        html: `
        <p>Hello <b>${name}</b>,</p>
        <p>Your first NEET test has been assigned. You can now login using:</p>
        <ul>
          <li>Email: ${email}</li>
          <li>Password: ${password}</li>
          <li>Login URL: <a href="${loginUrl}">${loginUrl}</a></li>
        </ul>
        <p>Please login and start your test within the assigned window.</p>
        <p>Best of luck!</p>
      `,
      });
      this.logger.log(
        `Login credentials email sent to ${email}, messageId: ${info.messageId}`
      );
    } catch (err) {
      this.logger.error(
        `Failed to send login credentials email to ${email}: ${err}`
      );
      throw err; // Let Bull retry
    }
  }
}
