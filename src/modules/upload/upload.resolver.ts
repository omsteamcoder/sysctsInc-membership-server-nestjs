// src/modules/upload/upload.resolver.ts
import { Resolver, Mutation, Args, Context } from "@nestjs/graphql";
import { UseGuards } from "@nestjs/common";
import { GraphQLUpload, FileUpload } from "graphql-upload-ts";
import { createWriteStream } from "fs";
import { join } from "path";
import { v4 as uuidv4 } from "uuid";
import {
  UploadResponseDto,
  DeleteResponseDto,
} from "./dto/upload-response.dto";
import { UploadService } from "./upload.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Resolver()
export class UploadResolver {
  constructor(private readonly uploadService: UploadService) {}

  @Mutation(() => UploadResponseDto)
  async uploadResume(
    @Args({ name: "file", type: () => GraphQLUpload }) fileUpload: FileUpload
  ): Promise<UploadResponseDto> {
    const { createReadStream, filename, mimetype } = fileUpload;

    // Validate file type
    const allowedMimes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
    ];

    if (!allowedMimes.includes(mimetype)) {
      throw new Error(
        `Invalid file type: ${mimetype}. Only PDF, DOC, DOCX, and TXT files are allowed.`
      );
    }

    const uniqueName = `${uuidv4()}${this.getFileExtension(filename)}`;
    const uploadPath = join(process.cwd(), "uploads", "resumes", uniqueName);

    return new Promise(async (resolve, reject) => {
      const stream = createReadStream();
      const writeStream = createWriteStream(uploadPath);

      let fileSize = 0;

      stream.on("data", (chunk) => {
        fileSize += chunk.length;
      });

      stream
        .pipe(writeStream)
        .on("finish", async () => {
          try {
            // Create a mock Multer file object
            const fileInfo: any = {
              fieldname: "file",
              originalname: filename,
              encoding: "7bit",
              mimetype: mimetype,
              destination: join(process.cwd(), "uploads", "resumes"),
              filename: uniqueName,
              path: uploadPath,
              size: fileSize,
            };

            const result = await this.uploadService.handleFileUpload(
              fileInfo,
              "resumes"
            );
            resolve(result);
          } catch (error) {
            reject(error);
          }
        })
        .on("error", (error) => {
          reject(new Error(`File upload failed: ${error.message}`));
        });
    });
  }

  @Mutation(() => UploadResponseDto)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async uploadDocument(
    @Args({ name: "file", type: () => GraphQLUpload }) fileUpload: FileUpload,
    @Args("type", { nullable: true }) type: string = "documents"
  ): Promise<UploadResponseDto> {
    const { createReadStream, filename, mimetype } = fileUpload;

    // Validate file type - allow all image types
    const allowedMimes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "image/tiff",
      "image/bmp",
      "image/svg+xml",
    ];

    if (!allowedMimes.includes(mimetype)) {
      throw new Error(
        `Invalid file type: ${mimetype}. Only PDF, DOC, DOCX, TXT, and image files are allowed.`
      );
    }

    const uniqueName = `${uuidv4()}${this.getFileExtension(filename)}`;
    const uploadPath = join(process.cwd(), "uploads", type, uniqueName);

    return new Promise(async (resolve, reject) => {
      const stream = createReadStream();
      const writeStream = createWriteStream(uploadPath);

      let fileSize = 0;

      stream.on("data", (chunk) => {
        fileSize += chunk.length;
      });

      stream
        .pipe(writeStream)
        .on("finish", async () => {
          try {
            const fileInfo: any = {
              fieldname: "file",
              originalname: filename,
              encoding: "7bit",
              mimetype: mimetype,
              destination: join(process.cwd(), "uploads", type),
              filename: uniqueName,
              path: uploadPath,
              size: fileSize,
            };

            const result = await this.uploadService.handleFileUpload(
              fileInfo,
              type
            );
            resolve(result);
          } catch (error) {
            reject(error);
          }
        })
        .on("error", (error) => {
          reject(new Error(`File upload failed: ${error.message}`));
        });
    });
  }
  @Mutation(() => DeleteResponseDto)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async deleteUploadedFile(
    @Args("filename") filename: string,
    @Args("type", { defaultValue: "resumes" }) type: string
  ): Promise<DeleteResponseDto> {
    const fileInfo = this.uploadService.getFileInfo(filename, type);
    const deleted = await this.uploadService.deleteFile(fileInfo.path);

    if (deleted) {
      return { success: true, message: "File deleted successfully" };
    } else {
      return { success: false, message: "Failed to delete file" };
    }
  }

  @Mutation(() => UploadResponseDto)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async updateFile(
    @Args("filename") filename: string,
    @Args("type") type: string,
    @Args({ name: "file", type: () => GraphQLUpload }) fileUpload: FileUpload
  ): Promise<UploadResponseDto> {
    // First delete the old file
    try {
      const fileInfo = this.uploadService.getFileInfo(filename, type);
      await this.uploadService.deleteFile(fileInfo.path);
    } catch (error) {
      // If old file doesn't exist, continue with upload
    }

    // Upload new file
    const { createReadStream, filename: newFilename, mimetype } = fileUpload;

    const uniqueName = `${uuidv4()}${this.getFileExtension(newFilename)}`;
    const uploadPath = join(process.cwd(), "uploads", type, uniqueName);

    return new Promise(async (resolve, reject) => {
      const stream = createReadStream();
      const writeStream = createWriteStream(uploadPath);

      let fileSize = 0;

      stream.on("data", (chunk) => {
        fileSize += chunk.length;
      });

      stream
        .pipe(writeStream)
        .on("finish", async () => {
          try {
            const fileInfo: any = {
              fieldname: "file",
              originalname: newFilename,
              encoding: "7bit",
              mimetype: mimetype,
              destination: join(process.cwd(), "uploads", type),
              filename: uniqueName,
              path: uploadPath,
              size: fileSize,
            };

            const result = await this.uploadService.handleFileUpload(
              fileInfo,
              type
            );
            resolve(result);
          } catch (error) {
            reject(error);
          }
        })
        .on("error", (error) => {
          reject(new Error(`File upload failed: ${error.message}`));
        });
    });
  }

  private getFileExtension(filename: string): string {
    return filename.includes(".") ? "." + filename.split(".").pop() : "";
  }
}
