// src/modules/image-optimization/image-optimization.processor.ts
import { Processor, Process } from "@nestjs/bull";
import { Job } from "bull";
import sharp from "sharp";
import * as fs from "fs/promises";
import { Injectable, Logger } from "@nestjs/common";

@Injectable()
@Processor("image-optimization-sys")
export class ImageOptimizationProcessor {
  private readonly logger = new Logger(ImageOptimizationProcessor.name);
  private readonly targetMaxSize = 20 * 1024; // 20KB target

  @Process("optimize-image")
  async handleImageOptimization(
    job: Job<{ filePath: string; originalSize: number }>,
  ) {
    const { filePath } = job.data;

    // Resolve the path to absolute
    const path = require("path");
    const absolutePath = path.isAbsolute(filePath)
      ? filePath
      : path.resolve(filePath);

    this.logger.log(
      `🔄 Processing image optimization job ${job.id} for ${absolutePath}`,
    );

    try {
      const fs = require("fs/promises");

      // Check if file exists
      try {
        await fs.access(absolutePath);
      } catch (error) {
        this.logger.warn(
          `File not found: ${absolutePath}, skipping optimization`,
        );
        return { skipped: true, reason: "File not found" };
      }

      // Rest of your optimization code...
      const imageBuffer = await fs.readFile(absolutePath);

      // Change the output path to be in the same directory
      const dir = path.dirname(absolutePath);
      const ext = path.extname(absolutePath);
      const basename = path.basename(absolutePath, ext);
      const newPath = path.join(dir, `${basename}.webp`);

      // 🔹 ALWAYS convert to WebP
      if (imageBuffer.length < 50 * 1024) {
        const webpBuffer = await sharp(imageBuffer)
          .webp({
            quality: 80,
            effort: 4,
          })
          .toBuffer();

        await fs.writeFile(newPath, webpBuffer);

        if (newPath !== filePath) {
          await fs.unlink(filePath);
        }

        this.logger.log(
          `🔄 Small image converted to WebP: ${imageBuffer.length} → ${webpBuffer.length}`,
        );

        return {
          converted: true,
          originalSize: imageBuffer.length,
          optimizedSize: webpBuffer.length,
        };
      }

      // 🔹 Large images: full optimization pipeline
      const optimizedBuffer =
        await this.optimizeImageWithSizeTarget(imageBuffer);

      await fs.writeFile(newPath, optimizedBuffer);

      if (newPath !== filePath) {
        await fs.unlink(filePath);
      }

      this.logger.log(
        `✅ Image optimized: ${imageBuffer.length} → ${optimizedBuffer.length}`,
      );

      return {
        success: true,
        originalSize: imageBuffer.length,
        optimizedSize: optimizedBuffer.length,
        reduction:
          (
            ((imageBuffer.length - optimizedBuffer.length) /
              imageBuffer.length) *
            100
          ).toFixed(1) + "%",
      };
    } catch (error) {
      this.logger.error(`❌ Image optimization failed for ${filePath}:`, error);
      throw error;
    }
  }

  private async optimizeImageWithSizeTarget(buffer: Buffer): Promise<Buffer> {
    let quality = 80;
    let currentBuffer: Buffer;
    let iterations = 0;
    const maxIterations = 5;

    // Get image metadata to determine original dimensions
    const metadata = await sharp(buffer).metadata();
    const originalWidth = metadata.width || 0;
    const originalHeight = metadata.height || 0;

    // Calculate square dimension based on the larger side
    const squareDimension = Math.max(originalWidth, originalHeight);

    // First optimization pass - resize with white padding to create uniform square
    currentBuffer = await sharp(buffer)
      .resize(squareDimension, squareDimension, {
        fit: "contain",
        background: { r: 255, g: 255, b: 255, alpha: 1 }, // White background for padding
      })
      .webp({
        quality: quality,
        effort: 6,
      })
      .toBuffer();

    // Progressive quality reduction if needed
    while (
      currentBuffer.length > this.targetMaxSize &&
      iterations < maxIterations &&
      quality > 30
    ) {
      quality -= 15;

      currentBuffer = await sharp(buffer)
        .resize(squareDimension, squareDimension, {
          fit: "contain",
          background: { r: 255, g: 255, b: 255, alpha: 1 }, // White background for padding
        })
        .webp({
          quality: Math.max(quality, 40),
          effort: 6,
        })
        .toBuffer();

      iterations++;
    }

    // If still too large after quality reduction, reduce dimensions more aggressively
    if (currentBuffer.length > this.targetMaxSize) {
      const aggressiveSize = Math.floor(squareDimension * 0.6);

      currentBuffer = await sharp(buffer)
        .resize(aggressiveSize, aggressiveSize, {
          fit: "contain",
          background: { r: 255, g: 255, b: 255, alpha: 1 }, // White background for padding
        })
        .webp({
          quality: 60,
          effort: 6,
        })
        .toBuffer();
    }

    return currentBuffer;
  }
}
