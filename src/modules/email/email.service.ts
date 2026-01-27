import { Injectable, Logger } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bull";
import { Queue } from "bull";

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(@InjectQueue("emailQueue-sys") private emailQueue: Queue) {}
  async sendVerificationOtpEmail(email: string, name: string, otp: string) {
    const job = await this.emailQueue.add(
      "sendVerificationOtpEmail",
      { email, name, otp },
      {
        priority: 1,
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
        removeOnComplete: true,
      }
    );

    this.logger.log(
      `OTP verification email queued for ${email}, Job ID: ${job.id}`
    );
    return job;
  }
async sendPasswordSetupEmail(
  email: string,
  name: string, // Added name parameter
  password: string,
  loginUrl: string
) {
  const job = await this.emailQueue.add(
    "sendPasswordSetupEmail",
    { email, name, password, loginUrl },
    {
      priority: 1,
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: true,
    }
  );

  this.logger.log(`Password setup email queued for ${email}`);
  return job;
}
  async sendWelcomeEmail(email: string, name: string) {
    const startTime = Date.now();

    const job = await this.emailQueue.add(
      "sendWelcomeEmail",
      { email, name },
      {
        delay: 100,
        priority: 3,
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
      }
    );

    const queueTime = Date.now() - startTime;
    this.logger.log(
      `Welcome email queued for ${email} - Queue time: ${queueTime}ms, Job ID: ${job.id}`
    );

    return job;
  }
  async sendVerificationSuccessEmail(email: string, name: string) {
    return this.emailQueue.add("sendVerificationSuccess", { email, name });
  }
  async sendVerificationEmail(email: string, name: string, token: string) {
    const startTime = Date.now();

    const job = await this.emailQueue.add(
      "sendVerificationEmail",
      { email, name, token },
      {
        priority: 1, // High priority for verification emails
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
        removeOnComplete: true,
      }
    );

    const queueTime = Date.now() - startTime;
    this.logger.log(
      `Verification email queued for ${email} - Queue time: ${queueTime}ms, Job ID: ${job.id}`
    );

    return job;
  }

  async sendPasswordResetEmail(email: string, name: string, token: string) {
    const job = await this.emailQueue.add(
      "sendPasswordResetEmail",
      { email, name, token },
      {
        priority: 1, // High priority for password reset
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
        removeOnComplete: true,
      }
    );

    this.logger.log(
      `Password reset email queued for ${email}, Job ID: ${job.id}`
    );
    return job;
  }

  async sendPasswordReset(email: string, token: string) {
    const job = await this.emailQueue.add(
      "sendPasswordReset",
      { email, token },
      {
        priority: 2,
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
      }
    );

    this.logger.log(
      `Password reset (token) email queued for ${email}, Job ID: ${job.id}`
    );
    return job;
  }
  // 🔹 Updated sendLoginCredentialsEmail with detailed debug logs
  async sendLoginCredentialsEmail(
    email: string,
    name: string,
    password: string,
    loginUrl: string
  ) {
    this.logger.debug(
      `Preparing to queue login credentials email for: ${email}`
    );
    this.logger.debug(
      `Payload => name: ${name}, password: ${password}, loginUrl: ${loginUrl}`
    );

    const startTime = Date.now();

    const job = await this.emailQueue.add(
      "sendLoginCredentialsEmail",
      {
        email,
        name,
        password,
        loginUrl,
      },
      {
        priority: 1, // High priority
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: true,
      }
    );

    const queueTime = Date.now() - startTime;

    this.logger.log(
      `Login credentials email queued for ${email} - Queue time: ${queueTime}ms, Job ID: ${job.id}`
    );
    this.logger.debug(`Job payload for ${email}:`, {
      email,
      name,
      password,
      loginUrl,
    });

    return job;
  }

  async getQueueMetrics() {
    try {
      const [waiting, active, completed, failed, delayed] = await Promise.all([
        this.emailQueue.getWaiting(),
        this.emailQueue.getActive(),
        this.emailQueue.getCompleted(),
        this.emailQueue.getFailed(),
        this.emailQueue.getDelayed(),
      ]);

      const totalJobs =
        waiting.length +
        active.length +
        completed.length +
        failed.length +
        delayed.length;

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        delayed: delayed.length,
        total: totalJobs,
        successRate:
          completed.length > 0
            ? (
                (completed.length / (completed.length + failed.length)) *
                100
              ).toFixed(2) + "%"
            : "0%",
      };
    } catch (error) {
      this.logger.error("Failed to get queue metrics:", error);
      return {
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        delayed: 0,
        total: 0,
        successRate: "0%",
        error: "Failed to fetch metrics",
      };
    }
  }

  async cleanOldJobs() {
    try {
      // Clean completed jobs older than 1 day
      await this.emailQueue.clean(86400000, "completed");
      // Clean failed jobs older than 7 days
      await this.emailQueue.clean(604800000, "failed");

      this.logger.log("Old email jobs cleaned successfully");
    } catch (error) {
      this.logger.error("Failed to clean old jobs:", error);
    }
  }
}
