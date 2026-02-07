// category-image.interceptor.ts
import { BadRequestException, Injectable, mixin, NestInterceptor, Type } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';

export function CategoryImageInterceptor(fieldName: string = 'image') {
  @Injectable()
  class CategoryImageInterceptorMixin implements NestInterceptor {
    fileInterceptor: NestInterceptor;

    constructor() {
      this.fileInterceptor = new (FileInterceptor(fieldName, {
        storage: diskStorage({
          destination: './uploads/tour/categories',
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
        limits: {
          fileSize: 5 * 1024 * 1024, // 5MB
        },
      }))();
    }

    intercept(context: any, next: any) {
      return this.fileInterceptor.intercept(context, next);
    }
  }

  return mixin(CategoryImageInterceptorMixin);
}