// src/modules/upload/upload.controller.ts
import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  UseInterceptors,
  UploadedFile,
  Body,
  BadRequestException,
  InternalServerErrorException,
  UseGuards,
  Res,
  HttpStatus,
  ParseIntPipe,
  UploadedFiles,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { UploadService, UploadResult } from "./upload.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { Response } from "express";
import { createReadStream, existsSync } from "fs";
import { extname, join } from "path";
import { FilesInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import * as fs from "fs";

@Controller("upload")
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  // Public upload endpoint for resumes (used by job applicants)
  @Post("resume")
  @UseInterceptors(FileInterceptor("file"))
  async uploadResume(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<UploadResult> {
    if (!file) {
      throw new BadRequestException("No file uploaded");
    }
    return this.uploadService.handleFileUpload(file, "resumes");
  }

  // Admin upload endpoint for various documents
  @Post("document")
  @UseInterceptors(FileInterceptor("file"))
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async uploadDocument(
    @UploadedFile() file: Express.Multer.File,
    @Body("type") type: string = "documents",
  ): Promise<UploadResult> {
    if (!file) {
      throw new BadRequestException("No file uploaded");
    }
    return this.uploadService.handleFileUpload(file, type);
  }

  // Multiple file upload
  @Post("multiple")
  @UseInterceptors(FileInterceptor("files"))
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async uploadMultiple(
    @UploadedFile() files: Express.Multer.File[],
    @Body("type") type: string = "documents",
  ): Promise<UploadResult[]> {
    if (!files || !Array.isArray(files) || files.length === 0) {
      throw new BadRequestException("No files uploaded");
    }

    const results: UploadResult[] = [];
    for (const file of files) {
      const result = await this.uploadService.handleFileUpload(file, type);
      results.push(result);
    }

    return results;
  }

  // Serve uploaded files
  @Get(":type/:filename")
  async serveFile(
    @Param("type") type: string,
    @Param("filename") filename: string,
    @Res() res: Response,
  ) {
    try {
      const fileInfo = this.uploadService.getFileInfo(filename, type);

      // Set appropriate headers based on file type
      const ext = filename.split(".").pop()?.toLowerCase() || "";
      const mimeTypes: { [key: string]: string } = {
        pdf: "application/pdf",
        doc: "application/msword",
        docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        txt: "text/plain",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        png: "image/png",
        gif: "image/gif",
      };

      const mimeType = mimeTypes[ext] || "application/octet-stream";

      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", `inline; filename="${filename}"`);

      const fileStream = createReadStream(fileInfo.path);
      fileStream.pipe(res);
    } catch (error) {
      throw new BadRequestException("File not found");
    }
  }

  // Download file with original name
  @Get("download/:type/:filename")
  async downloadFile(
    @Param("type") type: string,
    @Param("filename") filename: string,
    @Res() res: Response,
  ) {
    try {
      const fileInfo = this.uploadService.getFileInfo(filename, type);

      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename}"`,
      );

      const fileStream = createReadStream(fileInfo.path);
      fileStream.pipe(res);
    } catch (error) {
      throw new BadRequestException("File not found");
    }
  }

  // Get file info
  @Get("info/:type/:filename")
  async getFileInfo(
    @Param("type") type: string,
    @Param("filename") filename: string,
  ) {
    const fileInfo = this.uploadService.getFileInfo(filename, type);
    return {
      ...fileInfo,
      url: this.uploadService["generatePublicUrl"](filename, type), // Access private method
    };
  }

  @Post("tour/itinerary")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  @UseInterceptors(
    FilesInterceptor("images", 10, {
      storage: diskStorage({
        destination: (req, file, cb) => {
          const { tourId, dayNumber } = req.body;

          const safeTourId = tourId || "pending";
          const safeDay = dayNumber || "pending";

          const uploadPath = `./uploads/tour/itinerary/tour-${safeTourId}/day-${safeDay}`;
          fs.mkdirSync(uploadPath, { recursive: true });

          cb(null, uploadPath);
        },

        filename: (req, file, cb) => {
          const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
          cb(null, `${unique}${extname(file.originalname)}`);
        },
      }),
    }),
  )
  async uploadTourItineraryImages(
    @UploadedFiles() files: Express.Multer.File[],
    @Body("tourId") tourId: string,
    @Body("dayNumber") dayNumber: string,
  ) {
    if (!tourId || !dayNumber) {
      throw new BadRequestException("tourId and dayNumber are required");
    }

    return this.uploadService.uploadItineraryImages(
      files,
      Number(tourId),
      Number(dayNumber),
    );
  }

@Post("tour/package")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("admin")
@UseInterceptors(
  FilesInterceptor("images", 10, {
    storage: diskStorage({
      destination: (req, file, cb) => {
        // Always use temp directory for initial uploads
        const tempId = `temp-${Date.now()}`;
        const uploadPath = `./uploads/tour/packages/temp/${tempId}`;
        
        fs.mkdirSync(uploadPath, { recursive: true });
        cb(null, uploadPath);
      },
      filename: (req, file, cb) => {
        const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
        cb(null, `${unique}${extname(file.originalname)}`);
      },
    }),
  }),
)
async uploadTourPackageImages(
  @UploadedFiles() files: Express.Multer.File[],
) {
  if (!files?.length) {
    throw new BadRequestException("No files uploaded");
  }

  // Return URLs with temp structure
  const uploadedImages = files.map(file => {
    // Get the temp directory name from the file path
    const pathParts = file.path.split(/[/\\]/);
    const tempIndex = pathParts.indexOf('temp');
    const tempDir = pathParts[tempIndex + 1];
    
    return {
      url: `/uploads/tour/packages/temp/${tempDir}/${file.filename}`,
      size: file.size,
      filename: file.filename,
      isTemp: true
    };
  });

  return uploadedImages;
}

  // Delete uploaded file (admin only)
  @Delete(":type/:filename")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async deleteFile(
    @Param("type") type: string,
    @Param("filename") filename: string,
  ): Promise<{ success: boolean; message: string }> {
    const fileInfo = this.uploadService.getFileInfo(filename, type);
    const deleted = await this.uploadService.deleteFile(fileInfo.path);

    if (deleted) {
      return { success: true, message: "File deleted successfully" };
    } else {
      return { success: false, message: "Failed to delete file" };
    }
  }

  // Health check for upload service
  @Get("health")
  async healthCheck() {
    const stats = await this.uploadService["getUploadStats"](); // Access private method
    return {
      status: "ok",
      timestamp: new Date().toISOString(),
      uploadDirs: stats,
    };
  }
}
