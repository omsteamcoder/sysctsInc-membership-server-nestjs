// src/modules/upload/upload.service.ts
import {
  Injectable,
  BadRequestException,
  Logger,
  InternalServerErrorException,
  Inject,
} from "@nestjs/common";
import { existsSync, unlinkSync, statSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { ImageOptimizationService } from "../image-optimization/image-optimization.service";
import * as path from "path";
import * as fs from "fs/promises";

export interface UploadResult {
  url: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  originalName: string;
  uploadPath: string;
  optimized?: boolean;
  optimizationJobId?: string;
}

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);
  private readonly baseUploadPath: string;

  constructor(
    @Inject(ImageOptimizationService)
    private readonly imageOptimizationService: ImageOptimizationService,
  ) {
    this.baseUploadPath = join(process.cwd(), "uploads");
    this.ensureUploadDirectories();
  }

  private ensureUploadDirectories(): void {
    const directories = ["resumes", "documents", "images", "general"];

    directories.forEach((dir) => {
      const dirPath = join(this.baseUploadPath, dir);
      if (!existsSync(dirPath)) {
        mkdirSync(dirPath, { recursive: true });
        this.logger.log(`Created upload directory: ${dirPath}`);
      }
    });
  }

  async handleFileUpload(
    file: Express.Multer.File,
    uploadType: string = "general",
  ): Promise<UploadResult> {
    if (!file) {
      throw new BadRequestException("No file uploaded");
    }

    // Validate file type
    this.validateFileType(file.mimetype, uploadType);

    // Get actual file size
    const fileSize = await this.getFileSize(file.path);

    // Create public URL
    const publicUrl = this.generatePublicUrl(file.filename, uploadType);

    const result: UploadResult = {
      url: publicUrl,
      fileName: file.filename,
      fileSize: fileSize,
      mimeType: file.mimetype,
      originalName: file.originalname,
      uploadPath: file.path,
    };

    // Queue image optimization for image files
    if (this.isImageFile(file.mimetype)) {
      try {
        const optimizationJob =
          await this.imageOptimizationService.optimizeImageInBackground(
            file.path,
            fileSize,
          );

        if (optimizationJob) {
          result.optimized = true;
          result.optimizationJobId = optimizationJob.id.toString();
          this.logger.log(
            `Image optimization queued for: ${file.originalname} (Job: ${optimizationJob.id})`,
          );
        }
      } catch (error) {
        this.logger.error(
          `Failed to queue image optimization for ${file.originalname}:`,
          error,
        );
        // Don't throw error - proceed with original file
      }
    }

    this.logger.log(
      `File uploaded successfully: ${file.originalname} -> ${file.filename}`,
    );
    return result;
  }

  private isImageFile(mimeType: string): boolean {
    return mimeType.startsWith("image/");
  }

  private validateFileType(mimeType: string, uploadType: string): void {
    const resumeMimes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-word",
      "text/plain",
    ];

    const documentMimes = [
      ...resumeMimes,
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "image/tiff",
      "image/bmp",
      "image/svg+xml",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ];

    const imageMimes = [
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "image/tiff",
      "image/bmp",
      "image/svg+xml",
    ];

    let allowedMimes: string[];

    switch (uploadType) {
      case "resumes":
        allowedMimes = resumeMimes;
        break;
      case "images":
        allowedMimes = imageMimes;
        break;
      case "documents":
        allowedMimes = documentMimes;
        break;
      default:
        allowedMimes = [...resumeMimes, ...imageMimes];
    }

    if (!allowedMimes.includes(mimeType)) {
      throw new BadRequestException(
        `Invalid file type: ${mimeType}. Allowed types for ${uploadType}: ${allowedMimes.join(
          ", ",
        )}`,
      );
    }
  }

  private generatePublicUrl(fileName: string, uploadType: string): string {
    let baseUrl = process.env.APP_URL;

    if (!baseUrl) {
      // Determine base URL based on environment
      const port = process.env.PORT || 5000;
      const protocol = process.env.NODE_ENV === "production" ? "https" : "http";
      const host = process.env.HOST || "localhost";
      baseUrl = `${protocol}://${host}:${port}`;
    }

    return `${baseUrl}/uploads/${uploadType}/${fileName}`;
  }

  private async getFileSize(filePath: string): Promise<number> {
    try {
      const stats = statSync(filePath);
      return stats.size;
    } catch (error) {
      this.logger.error(`Error getting file size for ${filePath}:`, error);
      return 0;
    }
  }

  async uploadItineraryImages(
    files: Express.Multer.File[],
    tourId: number,
    dayNumber: number,
  ) {
    if (!files?.length) return [];

    const optimizedImages: {
      url: string;
      size: number;
      filename: string;
    }[] = [];

    for (const file of files) {
      const originalPath = file.path;

      // 🔹 Predict final WebP path
      const webpPath = originalPath.replace(/\.\w+$/, ".webp");

      // 🔹 Queue background optimization
      await this.imageOptimizationService.optimizeImageInBackground(
        originalPath,
        file.size,
      );

      optimizedImages.push({
        url: webpPath.replace(/^\.?\/?uploads/, "/uploads").replace(/\\/g, "/"), // ✅ Windows-safe
        size: file.size,
        filename: webpPath.split(/[\\/]/).pop()!,
      });
    }

    return optimizedImages;
  }

async uploadPackageImages(
  files: Express.Multer.File[],
): Promise<Array<{ url: string; size: number; filename: string; isTemp: boolean }>> {
  if (!files?.length) return [];

  const uploadedImages: Array<{ url: string; size: number; filename: string; isTemp: boolean }> = [];

  for (const file of files) {
    // Queue optimization - this will convert to WebP in background
    await this.imageOptimizationService.optimizeImageInBackground(
      file.path,
      file.size,
    );

    // The optimized file will be .webp extension
    const webpFilename = path.basename(file.path).replace(/\.\w+$/, '.webp');
    
    // Get temp directory from file path
    const pathParts = file.path.split(/[/\\]/);
    const tempIndex = pathParts.indexOf('temp');
    const tempDir = pathParts[tempIndex + 1];
    
    const url = `/uploads/tour/packages/temp/${tempDir}/${webpFilename}`;
    
    uploadedImages.push({
      url,
      size: file.size,
      filename: webpFilename,
      isTemp: true
    });
  }

  return uploadedImages;
}

// Remove complex cleanupTempFilesAfterPackageCreation method and replace with:
async moveTempToPermanent(packageId: number): Promise<void> {
  const tempBasePath = path.join(this.baseUploadPath, 'tour/packages/temp');
  const permanentBasePath = path.join(this.baseUploadPath, 'tour/packages');
  
  try {
    const tempDirs = await fs.readdir(tempBasePath);
    
    if (tempDirs.length === 0) {
      this.logger.warn('No temp directories found to move');
      return;
    }
    
    // Get the most recent temp directory
    const tempDir = tempDirs[tempDirs.length - 1];
    const sourcePath = path.join(tempBasePath, tempDir);
    const destPath = path.join(permanentBasePath, `package-${packageId}`);
    
    // Move the entire directory
    await fs.rename(sourcePath, destPath);
    this.logger.log(`Moved temp directory to: package-${packageId}`);
    
  } catch (error) {
    this.logger.error(`Failed to move temp files for package ${packageId}:`, error);
    throw error;
  }
}
  async cleanupTempFilesAfterPackageCreation(
    packageId: number,
    tempImageUrls: string[],
  ): Promise<string[]> {
    if (!tempImageUrls?.length) return [];

    const permanentUrls: string[] = [];
    const packageDir = join(
      this.baseUploadPath,
      `tour/packages/package-${packageId}`,
    );

    // Create permanent directory
    if (!existsSync(packageDir)) {
      mkdirSync(packageDir, { recursive: true });
    }

    for (const tempUrl of tempImageUrls) {
      try {
        // Convert URL to file path
        const tempPath = this.urlToFilePath(tempUrl);

        // Check if file exists
        if (!existsSync(tempPath)) {
          this.logger.warn(`Temp file not found: ${tempPath}`);
          continue;
        }

        const filename = path.basename(tempPath);
        const permanentPath = join(packageDir, filename);

        // Move file
        await fs.copyFile(tempPath, permanentPath);

        // Create permanent URL
        const permanentUrl = `/uploads/tour/packages/package-${packageId}/${filename}`;
        permanentUrls.push(permanentUrl);

        // Delete temp file and its directory if empty
        await fs.unlink(tempPath);
        await this.deleteEmptyDirectory(path.dirname(tempPath));

        this.logger.log(`Moved temp file: ${tempUrl} -> ${permanentUrl}`);
      } catch (error) {
        this.logger.error(`Failed to move temp file ${tempUrl}:`, error);
      }
    }

    return permanentUrls;
  }

  private urlToFilePath(url: string): string {
    // Remove leading slash and convert URL to file path
    const cleanUrl = url.startsWith("/") ? url.substring(1) : url;
    return join(process.cwd(), cleanUrl.replace(/\//g, path.sep));
  }

  private async deleteEmptyDirectory(dirPath: string): Promise<void> {
    try {
      const files = await fs.readdir(dirPath);
      if (files.length === 0) {
        await fs.rmdir(dirPath);
        this.logger.log(`Deleted empty directory: ${dirPath}`);
      }
    } catch (error) {
      // Directory might not exist or have permissions issue
      this.logger.debug(`Could not delete directory ${dirPath}:`, error);
    }
  }

  async deleteFile(filePath: string): Promise<boolean> {
    try {
      if (existsSync(filePath)) {
        unlinkSync(filePath);
        this.logger.log(`File deleted: ${filePath}`);
        return true;
      }
      return false;
    } catch (error) {
      this.logger.error(`Error deleting file: ${filePath}`, error);
      throw new InternalServerErrorException("Failed to delete file");
    }
  }

  getFileInfo(fileName: string, uploadType: string = "resumes") {
    const filePath = join(this.baseUploadPath, uploadType, fileName);

    if (!existsSync(filePath)) {
      throw new BadRequestException(`File not found: ${fileName}`);
    }

    try {
      const stats = statSync(filePath);
      return {
        path: filePath,
        exists: true,
        size: stats.size,
        modified: stats.mtime,
      };
    } catch (error) {
      throw new BadRequestException(`Error accessing file: ${fileName}`);
    }
  }

  // Add method to get optimization job status
  async getOptimizationStatus(jobId: string) {
    return this.imageOptimizationService.getJobStatus(jobId);
  }

  async getUploadStats() {
    const directories = ["resumes", "documents", "images", "general"];
    const stats: any = {};

    for (const dir of directories) {
      const dirPath = join(this.baseUploadPath, dir);
      if (existsSync(dirPath)) {
        stats[dir] = {
          exists: true,
          path: dirPath,
        };
      } else {
        stats[dir] = {
          exists: false,
          path: dirPath,
        };
      }
    }

    return stats;
  }
}
