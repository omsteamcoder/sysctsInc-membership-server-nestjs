// src/common/file-upload.interceptor.ts
import { Injectable, mixin, NestInterceptor, Type, BadRequestException, Inject } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { ImageOptimizationService } from '../modules/image-optimization/image-optimization.service';

export function FileUploadInterceptor(fieldName: string = 'image', destination: string = 'uploads') {
  @Injectable()
  class FileUploadInterceptorMixin implements NestInterceptor {
    fileInterceptor: NestInterceptor;

    constructor(
      @Inject(ImageOptimizationService)
      private readonly imageOptimizationService: ImageOptimizationService,
    ) {
      this.fileInterceptor = new (FileInterceptor(fieldName, {
        storage: diskStorage({
          destination: `./${destination}/tour`,
          filename: (req, file, callback) => {
            const uniqueName = uuidv4();
            // Always use .webp extension
            const filename = `${uniqueName}.webp`;
            callback(null, filename);
          },
        }),
        
        fileFilter: (req, file, callback) => {
          const allowedMimes = [
            'image/jpeg',
            'image/jpg', 
            'image/png',
            'image/webp',
            'image/tiff',
            'image/tif',
            'image/bmp',
            'image/gif',
            'image/svg+xml',
            'image/heic',
            'image/heif',
            'image/avif'
          ];
          
          if (!allowedMimes.includes(file.mimetype)) {
            return callback(new BadRequestException('Only image files are allowed!'), false);
          }
          callback(null, true);
        },
      }))();
    }

    async intercept(context: any, next: any) {
      const result = await this.fileInterceptor.intercept(context, next);
      
      // Queue image optimization in background
      const ctx = context.switchToHttp();
      const request = ctx.getRequest();
      
      if (request.file) {
        this.optimizeImageInBackground(request.file);
      }
      
      return result;
    }

    private async optimizeImageInBackground(file: Express.Multer.File) {
      const filePath = `./${file.destination}/${file.filename}`;
      
      // Queue optimization job and respond immediately
      await this.imageOptimizationService.optimizeImageInBackground(
        filePath, 
        file.size
      );
      
      console.log(`📤 Image optimization queued for: ${filePath}`);
    }
  }

  return mixin(FileUploadInterceptorMixin);
}