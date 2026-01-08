// src/common/image-optimization.middleware.ts
import { Injectable, NestMiddleware, BadRequestException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import sharp from 'sharp';
import * as path from 'path';
import * as fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class ImageOptimizationMiddleware implements NestMiddleware {
  private readonly allowedMimeTypes = [
    'image/jpeg', 'image/jpg', 'image/png', 'image/webp',
    'image/tiff', 'image/tif', 'image/bmp', 'image/gif',
    'image/svg+xml', 'image/heic', 'image/heif', 'image/avif'
  ];
  private readonly maxFileSize = 5 * 1024 * 1024; // 5MB
  private readonly targetMaxSize = 20 * 1024; // 20KB target

  async use(req: Request, res: Response, next: NextFunction) {
    // Skip if no file upload
    if (!req.is('multipart/form-data') || !req.file) {
      return next();
    }

    try {
      const file = req.file;
      
      // Validate file type
      if (!this.allowedMimeTypes.includes(file.mimetype)) {
        throw new BadRequestException('Invalid file type. Only JPEG, PNG, and WebP are allowed.');
      }

      // Validate file size
      if (file.size > this.maxFileSize) {
        throw new BadRequestException('File size too large. Maximum size is 5MB.');
      }

      // Determine target directory based on route
      const targetDir = this.getTargetDirectory(req);
      await this.ensureDirectoryExists(targetDir);

      // Generate optimized filename (always use .webp extension)
      const optimizedFileName = this.generateOptimizedFileName(file.originalname);
      const optimizedFilePath = path.join(targetDir, optimizedFileName);

      // Optimize and save image with size target
      const optimizedBuffer = await this.optimizeImageWithSizeTarget(file.buffer);
      
      // Save the optimized image
      await fs.writeFile(optimizedFilePath, optimizedBuffer);

      // Replace file path in request for the controller
      req.file['optimizedPath'] = optimizedFilePath;
      req.file['filename'] = optimizedFileName;
      req.file['size'] = optimizedBuffer.length;

      console.log(`Image optimized: ${file.size} bytes -> ${optimizedBuffer.length} bytes`);

      next();
    } catch (error) {
      throw new BadRequestException(`Image processing failed: ${typeof error === 'object' && error !== null && 'message' in error ? error.message : String(error)}`);
    }
  }

  private getTargetDirectory(req: Request): string {
    const baseUploadsDir = path.join(process.cwd(), 'uploads');
    
    if (req.originalUrl.includes('/blogs')) {
      return path.join(baseUploadsDir, 'blogs');
    } else if (req.originalUrl.includes('/centers')) {
      return path.join(baseUploadsDir, 'centers');
    } else {
      return path.join(baseUploadsDir, 'other');
    }
  }

  private async ensureDirectoryExists(dirPath: string): Promise<void> {
    try {
      await fs.access(dirPath);
    } catch {
      await fs.mkdir(dirPath, { recursive: true });
    }
  }

  private generateOptimizedFileName(originalName: string): string {
    const name = path.basename(originalName, path.extname(originalName)).replace(/[^a-zA-Z0-9]/g, '-');
    const timestamp = Date.now();
    const uniqueId = uuidv4().split('-')[0];
    
    // Always use .webp extension
    return `${name}-${timestamp}-${uniqueId}.webp`;
  }

  private async optimizeImageWithSizeTarget(buffer: Buffer): Promise<Buffer> {
    let quality = 80; // Start with good quality
    let currentBuffer: Buffer = buffer;
    let iterations = 0;
    const maxIterations = 5;

    // Get image metadata to determine dimensions
    const metadata = await sharp(buffer).metadata();
    const originalWidth = metadata.width || 0;
    const originalHeight = metadata.height || 0;
    
    // Calculate square dimension based on the larger side
    const squareDimension = Math.max(originalWidth, originalHeight);

    // First pass: resize with white padding to create uniform square and convert to WebP
    let sharpInstance = sharp(buffer)
      .resize(squareDimension, squareDimension, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255, alpha: 1 } // White background for padding
      })
      .webp({ 
        quality: quality,
        effort: 6 // Higher effort = better compression but slower
      });

    currentBuffer = await sharpInstance.toBuffer();

    // If still too large, progressively reduce quality
    while (currentBuffer.length > this.targetMaxSize && iterations < maxIterations && quality > 30) {
      quality -= 10;
      
      sharpInstance = sharp(buffer)
        .resize(squareDimension, squareDimension, {
          fit: 'contain',
          background: { r: 255, g: 255, b: 255, alpha: 1 } // White background for padding
        })
        .webp({ 
          quality: quality,
          effort: 6
        });

      currentBuffer = await sharpInstance.toBuffer();
      iterations++;
    }

    // If still too large, reduce the square dimension
    if (currentBuffer.length > this.targetMaxSize) {
      const reducedSize = Math.floor(squareDimension * 0.7);

      sharpInstance = sharp(buffer)
        .resize(reducedSize, reducedSize, {
          fit: 'contain',
          background: { r: 255, g: 255, b: 255, alpha: 1 } // White background for padding
        })
        .webp({ 
          quality: Math.max(quality, 40), // Don't go below 40% quality
          effort: 6
        });

      currentBuffer = await sharpInstance.toBuffer();
    }

    return currentBuffer;
  }
}