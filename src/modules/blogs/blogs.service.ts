import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { BlogInput } from "./dto/blog.input";
import slugify from "slugify";
import * as fs from "fs/promises";
import * as path from "path";

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "if",
  "is",
  "in",
  "on",
  "with",
  "for",
  "to",
  "of",
  "by",
  "from",
  "at",
  "as",
]);

const generateKeywords = (text: string, limit = 5): string[] => {
  return text
    .replace(/[^\w\s]/g, "") // remove punctuation
    .toLowerCase()
    .split(/\s+/) // split by whitespace
    .filter((word) => word && !STOPWORDS.has(word))
    .slice(0, limit); // take only first N keywords
};

@Injectable()
export class BlogsService {
  private readonly logger = new Logger(BlogsService.name);

  constructor(private readonly db: PostgresService) {}

  private generateSlug(title: string): string {
    return slugify(title, { lower: true, strict: true });
  }

  /**
   * Delete image file from filesystem
   */
  private async deleteImageFile(imagePath: string): Promise<void> {
    if (!imagePath) return;

    try {
      // Remove the leading slash to get relative path
      const relativePath = imagePath.startsWith("/")
        ? imagePath.substring(1)
        : imagePath;
      const fullPath = path.join(process.cwd(), relativePath);

      await fs.access(fullPath);
      await fs.unlink(fullPath);
      this.logger.log(`Deleted image file: ${fullPath}`);
    } catch (error) {
      // Log but don't throw error if file doesn't exist or can't be deleted
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as any).code === "ENOENT"
      ) {
        this.logger.warn(`Image file not found: ${imagePath}`);
      } else {
        this.logger.error(
          `Failed to delete image file ${imagePath}: ${
            (error as Error).message
          }`
        );
      }
    }
  }

  /**
   * Clean up old image when updating with new one
   */
  private async cleanupOldImage(
    oldImagePath: string,
    newImagePath: string
  ): Promise<void> {
    // Only delete if old image exists and is different from new one
    if (
      oldImagePath &&
      oldImagePath !== newImagePath &&
      oldImagePath !== "/uploads/blogs/"
    ) {
      await this.deleteImageFile(oldImagePath);
    }
  }

  async findAll() {
    const { rows } = await this.db.query(
      "SELECT * FROM blogs ORDER BY created_at DESC"
    );
    return rows;
  }

  async findBySlug(slug: string) {
    const { rows } = await this.db.query(
      "SELECT * FROM blogs WHERE slug = $1",
      [slug]
    );
    if (!rows.length) throw new NotFoundException("Blog not found");
    return rows[0];
  }

  async create(input: BlogInput) {
    if (!input.title) throw new ConflictException("Title is required");

    const slug = input.slug ?? this.generateSlug(input.title);

    const existing = await this.db.query(
      "SELECT 1 FROM blogs WHERE slug = $1",
      [slug]
    );
    if ((existing.rowCount ?? 0) > 0)
      throw new ConflictException("Blog with this slug already exists");

    const metaTitle = input.metaTitle ?? input.title;
    const metaDescription = input.metaDescription ?? input.excerpt ?? "";

    // FIX: Properly handle metaKeywords parsing
    let metaKeywords: string[] = [];
    if (input.metaKeywords) {
      if (Array.isArray(input.metaKeywords)) {
        metaKeywords = input.metaKeywords;
      } else if (typeof input.metaKeywords === "string") {
        try {
          // Handle case where it might be a JSON string
          const parsed = JSON.parse(input.metaKeywords);
          metaKeywords = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          // If not JSON, treat as comma-separated string
          metaKeywords = (input.metaKeywords as string)
            .split(",")
            .map((k) => k.trim())
            .filter((k) => k);
        }
      }
    } else {
      metaKeywords = generateKeywords(input.excerpt ?? input.title, 5);
    }
    const { rows } = await this.db.query(
      `INSERT INTO blogs 
    (slug, title, excerpt, author, published_date, read_time, category, image, content, 
     meta_title, meta_description, meta_keywords, featured)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::text[],$13)
    RETURNING *`,
      [
        slug,
        input.title,
        input.excerpt,
        input.author,
        input.date, // This maps to published_date
        input.readTime,
        input.category,
        input.image,
        input.content,
        metaTitle,
        metaDescription,
        metaKeywords,
        input.featured ?? false,
      ]
    );

    return rows[0];
  }

  async update(slug: string, input: BlogInput) {
    const existing = await this.findBySlug(slug);

    const updatedSlug = input.slug ?? existing.slug;
    const metaTitle =
      input.metaTitle ?? existing.meta_title ?? input.title ?? existing.title;
    const metaDescription =
      input.metaDescription ??
      existing.meta_description ??
      input.excerpt ??
      existing.excerpt;

    // FIX: Properly handle metaKeywords parsing for update
    let metaKeywords: string[] = [];
    if (input.metaKeywords !== undefined && input.metaKeywords !== null) {
      if (Array.isArray(input.metaKeywords)) {
        metaKeywords = input.metaKeywords;
      } else if (typeof input.metaKeywords === "string") {
        try {
          const parsed = JSON.parse(input.metaKeywords);
          metaKeywords = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          metaKeywords = (input.metaKeywords as string)
            .split(",")
            .map((k) => k.trim())
            .filter((k) => k);
        }
      }
    } else {
      metaKeywords =
        existing.meta_keywords ||
        generateKeywords(input.excerpt ?? input.title ?? existing.title, 5);
    }

    // Clean up old image if a new one is provided
    if (input.image && input.image !== existing.image) {
      await this.cleanupOldImage(existing.image, input.image);
    }

    const { rows } = await this.db.query(
      `UPDATE blogs SET
      slug=$1, title=$2, excerpt=$3, author=$4, published_date=$5, read_time=$6,
      category=$7, image=$8, content=$9,
      meta_title=$10, meta_description=$11, meta_keywords=$12::text[], featured=$13, updated_at=NOW()
    WHERE id=$14
    RETURNING *`,
      [
        updatedSlug,
        input.title ?? existing.title,
        input.excerpt ?? existing.excerpt,
        input.author ?? existing.author,
        input.date ?? existing.published_date, // Note: change existing.date to existing.published_date
        input.readTime ?? existing.read_time,
        input.category ?? existing.category,
        input.image ?? existing.image,
        input.content ?? existing.content,
        metaTitle,
        metaDescription,
        metaKeywords,
        input.featured ?? existing.featured,
        existing.id,
      ]
    );

    return rows[0];
  }

  async delete(slug: string) {
    // First get the blog to access the image path
    const blog = await this.findBySlug(slug);

    // Delete the blog from database
    const { rowCount } = await this.db.query(
      "DELETE FROM blogs WHERE slug = $1",
      [slug]
    );

    if ((rowCount ?? 0) > 0) {
      // Delete associated image file
      if (blog.image) {
        await this.deleteImageFile(blog.image);
      }
      return true;
    }

    return false;
  }

  /**
   * Utility method to delete multiple blogs and their images
   */
  async deleteMultiple(slugs: string[]): Promise<boolean> {
    try {
      // Get all blogs first to access their image paths
      const placeholders = slugs.map((_, index) => `$${index + 1}`).join(",");
      const { rows: blogs } = await this.db.query(
        `SELECT * FROM blogs WHERE slug IN (${placeholders})`,
        slugs
      );

      // Delete blogs from database
      const { rowCount } = await this.db.query(
        `DELETE FROM blogs WHERE slug IN (${placeholders})`,
        slugs
      );

      if ((rowCount ?? 0) > 0) {
        // Delete all associated image files
        const deletePromises = blogs
          .filter((blog) => blog.image)
          .map((blog) => this.deleteImageFile(blog.image));

        await Promise.allSettled(deletePromises);
        return true;
      }

      return false;
    } catch (error) {
      this.logger.error(
        `Failed to delete multiple blogs: ${(error as Error).message}`
      );
      return false;
    }
  }
  async cleanupOrphanedImages(): Promise<{
    deleted: string[];
    errors: string[];
  }> {
    const result = { deleted: [] as string[], errors: [] as string[] };

    try {
      // Get all image paths from database
      const { rows } = await this.db.query(
        "SELECT image FROM blogs WHERE image IS NOT NULL"
      );
      const dbImages = new Set(rows.map((row) => row.image));

      // Read uploads/blogs directory
      const uploadsDir = path.join(process.cwd(), "uploads", "blogs");
      const files = await fs.readdir(uploadsDir);

      // Find orphaned files (exist in filesystem but not in database)
      for (const file of files) {
        const filePath = `/uploads/blogs/${file}`;

        if (!dbImages.has(filePath)) {
          try {
            await this.deleteImageFile(filePath);
            result.deleted.push(filePath);
          } catch (error) {
            result.errors.push(
              `Failed to delete ${filePath}: ${(error as Error).message}`
            );
          }
        }
      }

      this.logger.log(
        `Cleaned up ${result.deleted.length} orphaned images, ${result.errors.length} errors`
      );
      return result;
    } catch (error) {
      this.logger.error(
        `Failed to cleanup orphaned images: ${(error as Error).message}`
      );
      throw error;
    }
  }
}
