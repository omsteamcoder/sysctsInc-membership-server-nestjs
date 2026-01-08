// src/modules/blogs/blogs.controller.ts
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  NotFoundException,
  ConflictException,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { BlogsService } from "./blogs.service";
import { BlogInput } from "./dto/blog.input";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { BlogImageInterceptor } from "./blog-upload.interceptor";
import fs from "fs"

@Controller("blogs")
export class BlogsController {
  constructor(private readonly blogsService: BlogsService) {}

  // ---------------------------
  // Public Routes
  // ---------------------------

  @Get()
  async findAll() {
    return this.blogsService.findAll();
  }

  @Get(":slug")
  async findBySlug(@Param("slug") slug: string) {
    const blog = await this.blogsService.findBySlug(slug);
    if (!blog) throw new NotFoundException("Blog not found");
    return blog;
  }

  // ---------------------------
  // Admin Routes
  // ---------------------------

   @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  @Post()
  @UseInterceptors(BlogImageInterceptor)
  async create(
    @Body() input: BlogInput,
    @UploadedFile() file?: Express.Multer.File
  ) {
    console.log("File received:", file);

    try {
      // Validate slug uniqueness BEFORE processing the file
      const slug = input.slug || this.generateSlug(input.title ?? "");
      await this.validateSlugUniqueness(slug);

      if (file) {
        input.image = `/uploads/blogs/${file.filename}`;
      } else {
        input.image = undefined;
      }

      return await this.blogsService.create(input);
      
    } catch (error) {
      // If validation fails, delete the uploaded file
      if (file) {
        await this.cleanupUploadedFile(file);
      }
      throw error;
    }
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  @Put(":slug")
  @UseInterceptors(BlogImageInterceptor)
  async update(
    @Param("slug") slug: string,
    @Body() input: BlogInput,
    @UploadedFile() file?: Express.Multer.File
  ) {
    console.log("File received for update:", file);

    try {
      // Validate slug uniqueness for update (if slug is being changed)
      if (input.slug && input.slug !== slug) {
        await this.validateSlugUniqueness(input.slug);
      }

      if (file) {
        input.image = `/uploads/blogs/${file.filename}`;
      }

      return await this.blogsService.update(slug, input);
      
    } catch (error) {
      // If validation fails, delete the uploaded file
      if (file) {
        await this.cleanupUploadedFile(file);
      }
      throw error;
    }
  }

  private generateSlug(title: string): string {
    const slugify = require('slugify');
    return slugify(title, { lower: true, strict: true });
  }

  private async validateSlugUniqueness(slug: string): Promise<void> {
    const existing = await this.blogsService.findBySlug(slug).catch(() => null);
    if (existing) {
      throw new ConflictException('Blog with this slug already exists');
    }
  }

  private async cleanupUploadedFile(file: Express.Multer.File): Promise<void> {
    try {
      const filePath = `./${file.destination}/${file.filename}`;
      await fs.promises.unlink(filePath);
      console.log(`🧹 Cleaned up uploaded file: ${filePath}`);
    } catch (error) {
      console.error('Failed to cleanup uploaded file:', error);
    }
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  @Delete(":slug")
  async delete(@Param("slug") slug: string) {
    return this.blogsService.delete(slug);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  @Post("cleanup/orphaned-images")
  async cleanupOrphanedImages() {
    return this.blogsService.cleanupOrphanedImages();
  }
}
