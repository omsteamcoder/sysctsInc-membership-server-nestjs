// src/modules/upload/upload.module.ts
import { Module } from "@nestjs/common";
import { UploadController } from "./upload.controller";
import { UploadService } from "./upload.service";
import { UploadResolver } from "./upload.resolver";
import { MulterModule } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { extname, join } from "path";
import { v4 as uuidv4 } from "uuid";
import { ImageOptimizationModule } from "../image-optimization/image-optimization.module";

@Module({
  imports: [
    MulterModule.register({
      storage: diskStorage({
        destination: (req, file, cb) => {
          let uploadType = "general";

          // Detect upload type from route
          if (req.url.includes("/upload/resume")) {
            uploadType = "resumes";
          } else if (req.url.includes("/upload/document")) {
            uploadType = req.body?.type || "documents";
          } else if (req.body?.type) {
            uploadType = req.body.type;
          }

          const uploadPath = join(process.cwd(), "uploads", uploadType);
          cb(null, uploadPath);
        },
        filename: (req, file, cb) => {
          const uniqueName = `${uuidv4()}${extname(file.originalname)}`;
          cb(null, uniqueName);
        },
      }),
      limits: {
        fileSize: 50 * 1024 * 1024, // Increased to 50MB to accept large images
      },
      fileFilter: (req, file, cb) => {
        const allowedMimes = [
          "application/pdf",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.ms-word",
          "text/plain",
          "image/jpeg",
          "image/png",
          "image/gif",
          "image/webp",
          "image/tiff",
          "image/bmp",
          "image/svg+xml",
        ];

        if (allowedMimes.includes(file.mimetype)) {
          cb(null, true);
        } else {
          cb(
            new Error(
              `Invalid file type: ${file.mimetype}. Only PDF, DOC, DOCX, TXT, and image files are allowed.`
            ),
            false
          );
        }
      },
    }),
    ImageOptimizationModule, // Add ImageOptimizationModule
  ],
  controllers: [UploadController],
  providers: [UploadService, UploadResolver],
  exports: [UploadService],
})
export class UploadModule {}
