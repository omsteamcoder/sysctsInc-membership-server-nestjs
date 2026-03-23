import { Processor, Process } from "@nestjs/bull";
import { Job } from "bull";
import { Injectable, Logger } from "@nestjs/common";
import * as nodemailer from "nodemailer";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { EmailLog } from "./entities/email-log.entity";

@Injectable()
@Processor("emailQueue-sys")
export class EmailProcessor {
  private readonly logger = new Logger(EmailProcessor.name);
  private transporter;

  constructor(
    @InjectRepository(EmailLog)
    private readonly emailLogRepo: Repository<EmailLog> // ✅ FIXED
  ) {
    this.transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD,
      },
    });

    // SMTP check
    this.transporter.verify((error) => {
      if (error) {
        console.error("❌ SMTP connection error:", error);
      } else {
        console.log("✅ SMTP server is ready to send emails");
      }
    });
  }




 // ✅ NEW: Custom/Bulk Email Handler
  @Process("sendCustomEmailSys")
  async handleCustomEmail(job: Job) {
    const { email, subject, html, templateId } = job.data;

    try {
      await this.transporter.sendMail({
        from: `"${process.env.CLIENT_NAME}" <${process.env.EMAIL_USER}>`,
        to: email,
        subject,
        html,
      });

      // ✅ SAVE SUCCESS
      await this.emailLogRepo.save({
        email,
        templateId,
        status: "sent",
      });

      this.logger.log(`Email sent to ${email}`);

    } catch (err: unknown) {
  const errorMessage =
    err instanceof Error ? err.message : "Unknown error";

  await this.emailLogRepo.save({
    email,
    templateId,
    status: "failed",
    error: errorMessage,
  });

  throw err;
}
  }






  @Process("sendWelcomeEmailSys")
  async handleWelcomeEmail(job: Job<{ email: string; name: string }>) {
    const startTime = Date.now();
    const { email, name } = job.data;

    try {
      await this.transporter.sendMail({
        from: `"${process.env.CLIENT_NAME}" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: `Welcome to ${process.env.CLIENT_NAME}!`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #2563eb;">Welcome to ${process.env.CLIENT_NAME}, ${name}!</h1>
            <p>Thank you for registering with ${process.env.CLIENT_NAME}.</p>
            <p>We're excited to help you!</p>
            <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="color: #059669;">Next Steps:</h3>
              <ul>
                <li>Complete your  profile</li>
                <li>Explore our plans and packages</li>
                <li>Pay to become a member</li>
              </ul>
            </div>
            <p>Best regards,<br>${process.env.CLIENT_NAME} Team</p>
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

  @Process("sendVerificationEmailSys")
  async handleVerificationEmail(
    job: Job<{ email: string; name: string; token: string }>,
  ) {
    const startTime = Date.now();
    const { email, name, token } = job.data;

    try {
      const verificationUrl = `${
        process.env.FRONTEND_URLS?.split(",")[0]
      }/email-verify?token=${token}`;

      await this.transporter.sendMail({
        from: `"${process.env.CLIENT_NAME}" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: `Verify Your Email - ${process.env.CLIENT_NAME}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #2563eb;">Email Verification</h1>
            <p>Hello <strong>${name}</strong>,</p>
            <p>Welcome to ${process.env.CLIENT_NAME}! Please verify your email address to activate your account and access all features.</p>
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
               <strong>Note:</strong> If you didn't create an account with ${process.env.CLIENT_NAME}, please ignore this email.
             </p>
           </div>
            
            <p>Best regards,<br><strong> ${process.env.CLIENT_NAME} Team</strong></p>
          </div>
        `,
      });

      const processingTime = Date.now() - startTime;
      this.logger.log(
        `Verification email sent to ${email} in ${processingTime}ms`,
      );

      return { success: true, email, processingTime };
    } catch (error) {
      this.logger.error(
        `Failed to send verification email to ${email}:`,
        error,
      );
      throw error;
    }
  }

@Process("sendPasswordResetEmailSys")
async handlePasswordResetEmail(
  job: Job<{ email: string; name: string; token: string }>
) {
  const startTime = Date.now();
  const { email, name, token } = job.data;

  try {
    console.log("📨 Processing password reset job:", job.id);
    console.log("➡ Sending password reset email to:", email);

    const resetUrl = `${
      process.env.FRONTEND_URLS?.split(",")[0]
    }/portal/reset-password?token=${token}`;

    const info = await this.transporter.sendMail({
      from: `"${process.env.CLIENT_NAME}" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: `Reset Your Password -${process.env.CLIENT_NAME}`,
      html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #dc2626;">Password Reset Request</h1>
            <p>Hello <strong>${name}</strong>,</p>
            <p>We received a request to reset your password for your ${process.env.CLIENT_NAME} account.</p>
            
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
            
            <p>Best regards,<br><strong>${process.env.CLIENT_NAME} Team</strong></p>
          </div>
        `,
    });

    // ✅ SMTP Response Logs
    console.log("✅ SMTP Accepted:", info.accepted);
    console.log("📩 Message ID:", info.messageId);
    console.log("📦 Full SMTP Response:", info);

    const processingTime = Date.now() - startTime;

    this.logger.log(
      `Password reset email sent to ${email} in ${processingTime}ms`
    );

    return { success: true, email, processingTime };

  } catch (error) {
    console.error("❌ SMTP SEND FAILED:", error);

    this.logger.error(
      `Failed to send password reset email to ${email}:`,
      error
    );

    throw error;
  }
}

  @Process("sendVerificationOtpEmailSys")
  async handleVerificationOtpEmail(
    job: Job<{ email: string; name: string; otp: string }>,
  ) {
    const startTime = Date.now();
    const { email, name, otp } = job.data;

    try {
      await this.transporter.sendMail({
        from: `"${process.env.CLIENT_NAME}" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: `${otp} is your verification code`,
        html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px;">
          <h2 style="color: #111827;">Verify your email</h2>
          <p style="color: #4b5563;">Hello ${name},</p>
          <p style="color: #4b5563;">Use the following dynamic password (OTP) to complete your registration. This code is valid for 10 minutes.</p>
          
          <div style="background-color: #f3f4f6; padding: 16px; border-radius: 8px; text-align: center; margin: 25px 0;">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 4px; color: #0d9488;">${otp}</span>
          </div>
          
          <p style="color: #6b7280; font-size: 14px;">If you didn't request this, please ignore this email.</p>
          <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 20px 0;">
          <p style="color: #9ca3af; font-size: 12px;">Sent by ${process.env.CLIENT_NAME} Team</p>
        </div>
      `,
      });

      const processingTime = Date.now() - startTime;
      this.logger.log(`OTP Email sent to ${email} in ${processingTime}ms`);
      return { success: true };
    } catch (error) {
      this.logger.error(`Failed to send OTP email to ${email}:`, error);
      throw error; // This allows Bull to retry based on your attempts setting
    }
  }
  @Process("sendVerificationSuccessSys")
  async handleVerificationSuccess(job: Job<{ email: string; name: string }>) {
    const { email, name } = job.data;
    await this.transporter.sendMail({
      from: `"${process.env.CLIENT_NAME}" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: "Email Verified Successfully!",
      html: `<h1>Success!</h1><p>Hi ${name}, your email has been verified. You can now complete your profile.</p>`,
    });
  }

  @Process("sendPasswordResetSys")
  async handlePasswordReset(job: Job<{ email: string; token: string }>) {
    const startTime = Date.now();
    const { email, token } = job.data;

    try {
      await this.transporter.sendMail({
        from: `"${process.env.CLIENT_NAME}" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: `Password Reset Request - ${process.env.CLIENT_NAME}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #dc2626;">Password Reset</h1>
            <p>You requested a password reset for your ${process.env.CLIENT_NAME} account.</p>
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
        `Password reset email sent to ${email} in ${processingTime}ms`,
      );

      return { success: true, processingTime };
    } catch (error) {
      this.logger.error(
        `Failed to send password reset email to ${email}:`,
        error,
      );
      throw error;
    }
  }
  @Process("sendPasswordSetupEmailSys")
  async handlePasswordSetup(job: Job) {
    const { email, name, password, loginUrl } = job.data;
    const clientName = process.env.CLIENT_NAME || "Subha Yathra Services";

    await this.transporter.sendMail({
      to: email,
      subject: `Your Account Credentials - ${clientName}`,
      html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px;">
        <h2 style="color: #2563eb;">Welcome to ${clientName}</h2>
        <p>Hello <strong>${name || "User"}</strong>,</p>
        <p>Your account has been created by the Administrator. You can now login to our portal using the temporary credentials below.</p>
        
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 5px 0;"><strong>Email:</strong> ${email}</p>
          <p style="margin: 5px 0;"><strong>Temporary Password:</strong> <code style="color: #dc2626; font-size: 1.1em;">${password}</code></p>
        </div>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${loginUrl}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
            Login & Complete Profile
          </a>
        </div>

        <div style="background-color: #fef3cd; padding: 15px; border-radius: 6px; margin: 20px 0;">
          <p style="color: #92400e; margin: 0; font-size: 14px;">
            <strong>Security Tip:</strong> We recommend changing this temporary password immediately after your first login.
          </p>
        </div>

        <p>Best regards,<br><strong>${clientName} Team</strong></p>
      </div>
    `,
    });
  }

  @Process("sendLoginCredentialsEmailSys")
  async handleLoginCredentialsEmail(job: Job) {
    const { email, name, password, loginUrl } = job.data;
    const clientName = process.env.CLIENT_NAME;

    await this.transporter.sendMail({
      from: `"${clientName} Portal" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: `Access Your ${clientName} Account`,
      html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px;">
        <h2 style="color: #059669;">Login Credentials</h2>
        <p>Hello <strong>${name}</strong>,</p>
        <p>Your access to the ${clientName} portal is ready. Use the details below to sign in:</p>
        
        <div style="background-color: #f9fafb; border-left: 4px solid #059669; padding: 15px; margin: 20px 0;">
          <ul style="list-style: none; padding: 0; margin: 0;">
            <li style="margin-bottom: 10px;"><strong>Login Email:</strong> ${email}</li>
            <li><strong>Password:</strong> <code style="background: #eee; padding: 2px 4px;">${password}</code></li>
          </ul>
        </div>

        <div style="text-align: center; margin: 25px 0;">
          <a href="${loginUrl}" style="background-color: #059669; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
            Sign In Now
          </a>
        </div>

        <p style="color: #6b7280; font-size: 14px;">If you have any issues logging in, please contact your administrator.</p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 20px 0;">
        <p>Best regards,<br><strong>${clientName} Team</strong></p>
      </div>
    `,
    });
  }
}
