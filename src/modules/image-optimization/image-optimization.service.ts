// src/modules/image-optimization/image-optimization.service.ts
import { Injectable, Logger } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bull";
import { Queue } from "bull";

@Injectable()
export class ImageOptimizationService {
  private readonly logger = new Logger(ImageOptimizationService.name);

  constructor(
    @InjectQueue("image-optimization-sys") private optimizationQueue: Queue,
  ) {}

  async optimizeImageInBackground(filePath: string, originalSize: number) {
    try {
      const job = await this.optimizationQueue.add(
        "optimize-image",
        {
          filePath,
          originalSize,
        },
        {
          delay: 1000, // Start after 1 second
          removeOnComplete: true,
          removeOnFail: false,
        },
      );

      this.logger.log(
        `📤 Image optimization job queued: ${job.id} for ${filePath}`,
      );

      return job;
    } catch (error) {
      this.logger.error("Failed to queue image optimization job:", error);
    }
  }

  // Optional: Get job status
  async getJobStatus(jobId: string) {
    const job = await this.optimizationQueue.getJob(jobId);
    if (!job) return null;

    const state = await job.getState();
    return {
      id: job.id,
      state,
      progress: job.progress(),
      data: job.data,
    };
  }
}
