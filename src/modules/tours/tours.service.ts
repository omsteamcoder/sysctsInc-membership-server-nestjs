import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
  Inject,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";
import { CreateTourPackageDto } from "./dto/create-tour-package.dto";
import { UpdateTourPackageDto } from "./dto/update-tour-package.dto";
import { SearchToursDto } from "./dto/search-tours.dto";
import { UpdateItineraryDayDto } from "./dto/update-itinerary-day.dto";
import * as fs from "fs/promises";
import * as path from "path";
import { existsSync, unlinkSync, statSync, mkdirSync } from "fs"; // Sync methods for sync operations
import { ImageOptimizationService } from "modules/image-optimization/image-optimization.service";
import sharp from "sharp";
import { Cron, CronExpression } from "@nestjs/schedule"; // ADD THIS IMPORT

@Injectable()
export class ToursService {
  private readonly logger = new Logger(ToursService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
    private readonly imageOptimizationService: ImageOptimizationService,
  ) {}
  async onModuleInit() {
    // Clean up on startup
    await this.cleanupOrphanedImages();
  }
  // ========== TOUR CATEGORIES ==========
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async scheduledImageCleanup() {
    this.logger.log("Starting scheduled image cleanup...");
    await this.cleanupOrphanedImages();
    await this.cleanupOldCache();
  }

  private async cleanupOrphanedImages(): Promise<void> {
    try {
      const uploadDir = path.join(
        process.cwd(),
        "uploads",
        "tour",
        "destinations",
      );

      if (!existsSync(uploadDir)) return;

      // Get all files in upload directory
      const files = await fs.readdir(uploadDir);

      // Get all image URLs from database
      const dbResult = await this.db.query(
        `SELECT image_url, gallery FROM tour_destinations`,
      );

      const dbImages = new Set<string>();
      dbResult.rows.forEach((row) => {
        if (row.image_url) {
          const fileName = path.basename(row.image_url);
          dbImages.add(fileName);
        }
        if (row.gallery && Array.isArray(row.gallery)) {
          row.gallery.forEach((url: string) => {
            const fileName = path.basename(url);
            dbImages.add(fileName);
          });
        }
      });

      // Delete files not in database
      for (const file of files) {
        if (!dbImages.has(file)) {
          const filePath = path.join(uploadDir, file);
          const stats = await fs.stat(filePath);

          // Only delete files older than 7 days (to avoid deleting recently uploaded files)
          const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

          if (stats.mtimeMs < sevenDaysAgo) {
            await fs.unlink(filePath);
            this.logger.log(`Cleaned up orphaned image: ${file}`);
          }
        }
      }
    } catch (error) {
      this.logger.error("Error during orphaned image cleanup:", error);
    }
  }

  private async cleanupOldCache(): Promise<void> {
    try {
      // Get all cache keys
      const pattern = "tour_destinations:*";
      const keys = await this.cache.keys(pattern);

      // Filter old cache keys (you might need Redis-specific implementation)
      // This is a simplified version
      const oneHourAgo = Date.now() - 60 * 60 * 1000;

      for (const key of keys) {
        const keyInfo = await this.cache.getKeyInfo(key);
        if (keyInfo && keyInfo.lastAccess < oneHourAgo) {
          await this.cache.del(key);
          this.logger.debug(`Cleaned up old cache key: ${key}`);
        }
      }
    } catch (error) {
      this.logger.error("Error during cache cleanup:", error);
    }
  }
  async createCategory(data: {
    name: string;
    slug: string;
    description?: string;
    image_url?: string;
    display_order?: number;
    meta_title?: string;
    meta_description?: string;
    is_active?: boolean;
  }) {
    const query = `
      INSERT INTO tour_categories (
  name,
  slug,
  description,
  image_url,
  display_order,
  meta_title,
  meta_description,
  is_active,
  created_at,
  updated_at
)
 VALUES ($1, $2, $3, $4, $5, $6, $7,$8, NOW(), NOW())
      RETURNING *
    `;

    try {
      const result = await this.db.query(query, [
        data.name,
        data.slug,
        data.description ?? null,
        data.image_url ?? null,
        data.display_order ?? 0,
        data.meta_title ?? null,
        data.meta_description ?? null,
        data.is_active ?? true, // ✅ $8
      ]);

      await this.cache.delPattern("tour_categories:*");
      this.logger.log(`Tour category created: ${data.name}`);
      return result.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException("Category slug already exists");
      }
      this.logger.error("Error creating tour category:", error);
      throw error;
    }
  }

  async findAllCategories(activeOnly = false) {
    const cacheKey = `tour_categories:${activeOnly ? "active" : "all"}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    let query = "SELECT * FROM tour_categories";
    if (activeOnly) {
      query += " WHERE is_active = true";
    }
    query += " ORDER BY display_order, name";

    const result = await this.db.query(query);
    await this.cache.set(cacheKey, result.rows, 300);
    return result.rows;
  }

  async findCategoryById(id: number) {
    const cacheKey = `tour_category:${id}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    const result = await this.db.query(
      "SELECT * FROM tour_categories WHERE id = $1",
      [id],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(`Tour category with ID ${id} not found`);
    }

    await this.cache.set(cacheKey, result.rows[0], 300);
    return result.rows[0];
  }

  async updateCategory(id: number, data: any) {
    await this.findCategoryById(id);

    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    const fields = [
      "name",
      "slug",
      "description",
      "image_url",
      "display_order",
      "meta_title",
      "meta_description",
      "is_active",
    ];

    fields.forEach((field) => {
      if (data[field] !== undefined) {
        updates.push(`${field} = $${paramCount}`);
        values.push(data[field]);
        paramCount++;
      }
    });

    if (updates.length === 0) {
      throw new BadRequestException("No fields to update");
    }

    updates.push("updated_at = NOW()");

    const query = `
      UPDATE tour_categories 
      SET ${updates.join(", ")}
      WHERE id = $${paramCount}
      RETURNING *
    `;
    values.push(id);

    try {
      const result = await this.db.query(query, values);
      await Promise.all([
        this.cache.del(`tour_category:${id}`),
        this.cache.delPattern("tour_categories:*"),
      ]);
      return result.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException("Category slug already exists");
      }
      throw error;
    }
  }

  async handleCategoryImageUpload(file: Express.Multer.File): Promise<string> {
    const uploadsDir = path.join(
      process.cwd(),
      "uploads",
      "tour",
      "categories",
    );

    // Ensure directory exists
    if (!existsSync(uploadsDir)) {
      await fs.mkdir(uploadsDir, { recursive: true });
    }

    // Generate unique filename
    const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(2)}.webp`;
    const filePath = path.join(uploadsDir, uniqueName);

    // Optimize image (using your existing image optimization service)
    const optimizedBuffer = await this.optimizeCategoryImage(file.buffer);

    // Save optimized image
    await fs.writeFile(filePath, optimizedBuffer);

    // Queue for further optimization if needed
    await this.imageOptimizationService.optimizeImageInBackground(
      filePath,
      file.size,
    );

    return filePath;
  }

  async deleteCategoryImage(imageUrl: string): Promise<void> {
    try {
      // Extract filename from URL
      const filename = path.basename(imageUrl);
      const filePath = path.join(
        process.cwd(),
        "uploads",
        "tour",
        "categories",
        filename,
      );

      if (existsSync(filePath)) {
        await fs.unlink(filePath);
        this.logger.log(`Deleted category image: ${filePath}`);
      }
    } catch (error) {
      this.logger.error(`Failed to delete category image: ${imageUrl}`, error);
    }
  }
  private async optimizeCategoryImage(buffer: Buffer): Promise<Buffer> {
    // Basic optimization for immediate response
    return await sharp(buffer)
      .resize(800, 800, {
        fit: "contain",
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      })
      .webp({ quality: 80 })
      .toBuffer();
  }

  // ========== TOUR DEPARTURES ==========

  async createDeparture(data: {
    tour_package_id: number;
    departure_date: Date;
    end_date: Date;
    seats_available: number;
    cut_off_days?: number;
    special_notes?: string;
  }) {
    // Verify tour package exists
    await this.findTourPackageById(data.tour_package_id);

    const query = `
      INSERT INTO tour_departures (
        tour_package_id, departure_date, end_date, 
        seats_available, cut_off_days, special_notes,
        created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
      RETURNING *
    `;

    try {
      const result = await this.db.query(query, [
        data.tour_package_id,
        data.departure_date,
        data.end_date,
        data.seats_available,
        data.cut_off_days || 7,
        data.special_notes || null,
      ]);

      await Promise.all([
        this.cache.del(`tour_package:${data.tour_package_id}`),
        this.cache.delPattern("tour_packages:*"),
      ]);

      return result.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException(
          "Departure date already exists for this tour package",
        );
      }
      throw error;
    }
  }

  // ========== TOUR DESTINATIONS ==========

  async createDestination(data: {
    name: string;
    slug: string;
    state?: string;
    description?: string;
    highlights?: string;
    best_time_to_visit?: string;
    image_url?: string;
    gallery?: any[];
    is_popular?: boolean;
    is_active?: boolean;
    display_order?: number;
    meta_title?: string;
    meta_description?: string;
  }) {
    const query = `
      INSERT INTO tour_destinations (
        name, slug, state, description, highlights, best_time_to_visit,
        image_url, gallery, is_popular, is_active, display_order,
        meta_title, meta_description, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
      RETURNING *
    `;

    const result = await this.db.query(query, [
      data.name,
      data.slug,
      data.state || "Tamil Nadu",
      data.description || null,
      data.highlights || null,
      data.best_time_to_visit || null,
      data.image_url || null,
      JSON.stringify(data.gallery || []),
      data.is_popular || false,
      data.is_active !== undefined ? data.is_active : true,
      data.display_order || 0,
      data.meta_title || null,
      data.meta_description || null,
    ]);

    await this.cache.delPattern("tour_destinations:*");
    return result.rows[0];
  }

  async findAllDestinations(
    filters: {
      is_active?: boolean;
      is_popular?: boolean;
      state?: string;
      search?: string;
    } = {},
  ) {
    let query = "SELECT * FROM tour_destinations WHERE 1=1";
    const values: any[] = [];
    let paramCount = 1;

    if (filters.is_active !== undefined) {
      query += ` AND is_active = $${paramCount}`;
      values.push(filters.is_active);
      paramCount++;
    }

    if (filters.is_popular !== undefined) {
      query += ` AND is_popular = $${paramCount}`;
      values.push(filters.is_popular);
      paramCount++;
    }

    if (filters.state) {
      query += ` AND state = $${paramCount}`;
      values.push(filters.state);
      paramCount++;
    }

    if (filters.search) {
      query += ` AND (name ILIKE $${paramCount} OR description ILIKE $${paramCount})`;
      values.push(`%${filters.search}%`);
      paramCount++;
    }

    query += " ORDER BY display_order, name";

    const result = await this.db.query(query, values);
    return result.rows;
  }

  async findDestinationById(id: number) {
    const cacheKey = `tour_destination:${id}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    const result = await this.db.query(
      "SELECT * FROM tour_destinations WHERE id = $1",
      [id],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(`Destination with ID ${id} not found`);
    }

    const destination = result.rows[0];

    // Parse gallery from JSON string to array
    if (destination.gallery && typeof destination.gallery === "string") {
      try {
        destination.gallery = JSON.parse(destination.gallery);
      } catch (error) {
        this.logger.warn(
          `Failed to parse gallery for destination ${id}:`,
          error,
        );
        destination.gallery = [];
      }
    } else if (!destination.gallery) {
      destination.gallery = [];
    }

    // Ensure gallery is an array and remove duplicates
    if (Array.isArray(destination.gallery)) {
      destination.gallery = [
        ...new Set(
          destination.gallery.filter((url) => url && typeof url === "string"),
        ),
      ];
    }

    await this.cache.set(cacheKey, destination, 300);
    return destination;
  }

  async cleanupDestinationGallery(id: number): Promise<void> {
    try {
      const destination = await this.findDestinationById(id);

      if (destination.gallery && Array.isArray(destination.gallery)) {
        // Filter out empty, null, or invalid URLs
        const cleanedGallery = destination.gallery.filter(
          (url) =>
            url &&
            typeof url === "string" &&
            url.trim() !== "" &&
            url.startsWith("/uploads/"),
        );

        // Remove duplicates
        const uniqueGallery = [...new Set(cleanedGallery)];

        if (uniqueGallery.length !== destination.gallery.length) {
          await this.db.query(
            `UPDATE tour_destinations 
           SET gallery = $1::jsonb, updated_at = NOW() 
           WHERE id = $2`,
            [JSON.stringify(uniqueGallery), id],
          );

          await this.clearDestinationCaches(id);
          this.logger.log(
            `Cleaned gallery for destination ${id}: ${destination.gallery.length} → ${uniqueGallery.length} items`,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to cleanup gallery for destination ${id}:`,
        error,
      );
    }
  }
  async updateDestination(id: number, data: any) {
    const existingDestination = await this.findDestinationById(id);

    // Handle image deletion if new image is being uploaded
    if (data.image_url && existingDestination.image_url !== data.image_url) {
      // Delete old image if it exists
      if (existingDestination.image_url) {
        await this.deleteDestinationImage(existingDestination.image_url);
      }
    }

    // Handle gallery image deletions
    if (data.gallery && Array.isArray(existingDestination.gallery)) {
      const newGallery = data.gallery;
      const oldGallery = existingDestination.gallery;

      // Find images to delete (present in old but not in new)
      const imagesToDelete = oldGallery.filter(
        (url) => !newGallery.includes(url),
      );

      // Delete removed images
      for (const imageUrl of imagesToDelete) {
        await this.deleteDestinationImage(imageUrl);
      }
    }

    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    const fields = [
      "name",
      "slug",
      "state",
      "description",
      "highlights",
      "best_time_to_visit",
      "image_url",
      "gallery",
      "is_popular",
      "is_active",
      "display_order",
      "meta_title",
      "meta_description",
    ];

    fields.forEach((field) => {
      if (data[field] !== undefined) {
        if (field === "gallery") {
          updates.push(`${field} = $${paramCount}`);
          values.push(JSON.stringify(data[field] || []));
        } else {
          updates.push(`${field} = $${paramCount}`);
          values.push(data[field]);
        }
        paramCount++;
      }
    });

    if (updates.length === 0) {
      throw new BadRequestException("No fields to update");
    }

    updates.push("updated_at = NOW()");

    const query = `
    UPDATE tour_destinations 
    SET ${updates.join(", ")}
    WHERE id = $${paramCount}
    RETURNING *
  `;
    values.push(id);

    try {
      const result = await this.db.query(query, values);

      // CLEAR ALL RELEVANT CACHES
      await this.clearDestinationCaches(id);

      return result.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException("Destination slug already exists");
      }
      throw error;
    }
  }

  // Add cache clearing method
  private async clearDestinationCaches(destinationId: number): Promise<void> {
    try {
      const cacheKeys = [
        `tour_destination:${destinationId}`,
        `tour_destinations:active`,
        `tour_destinations:all`,
        `tour_destinations:popular:*`,
      ];

      // Clear specific caches
      await Promise.all(cacheKeys.map((key) => this.cache.delPattern(key)));

      // Clear all destination-related caches
      await this.cache.delPattern("tour_destinations:*");

      // Clear tour package caches that might include this destination
      await this.cache.delPattern("tour_packages:*");

      this.logger.debug(`Cleared caches for destination ${destinationId}`);
    } catch (error) {
      this.logger.error(
        `Failed to clear caches for destination ${destinationId}:`,
        error,
      );
    }
  }

  async toggleDestinationActive(id: number) {
    const destination = await this.findDestinationById(id);

    const result = await this.db.query(
      `UPDATE tour_destinations 
       SET is_active = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [!destination.is_active, id],
    );

    await Promise.all([
      this.cache.del(`tour_destination:${id}`),
      this.cache.delPattern("tour_destinations:*"),
    ]);

    return result.rows[0];
  }

  async getPopularDestinations(limit = 8) {
    const cacheKey = `tour_destinations:popular:${limit}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const query = `
      SELECT td.*, COUNT(tpd.tour_package_id) as tour_count
      FROM tour_destinations td
      LEFT JOIN tour_package_destinations tpd ON td.id = tpd.destination_id
      WHERE td.is_active = true AND td.is_popular = true
      GROUP BY td.id
      ORDER BY tour_count DESC, td.name
      LIMIT $1
    `;

    const result = await this.db.query(query, [limit]);
    await this.cache.set(cacheKey, result.rows, 600);
    return result.rows;
  }

  // ========== TOUR PACKAGES ==========

  async findAllTourPackages(filters: SearchToursDto = {}) {
    const cacheKey = `tour_packages:${JSON.stringify(filters)}`;

    const cached = await this.cache.get(cacheKey);
    if (cached && !filters.noCache) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    let query = `
      SELECT 
        tp.*,
        tc.name as category_name,
        tc.slug as category_slug,
        ARRAY_AGG(DISTINCT td.name) AS destination_names,
ARRAY_AGG(DISTINCT td.slug) AS destination_slugs,
JSON_AGG(
  DISTINCT JSONB_BUILD_OBJECT(
    'id', td.id,
    'name', td.name,
    'slug', td.slug,
    'image_url', td.image_url
  )
)::json AS destinations,
       (
  SELECT COALESCE(
    JSON_AGG(
      JSON_BUILD_OBJECT(
        'id', d.id,
        'departure_date', d.departure_date,
        'end_date', d.end_date,
        'seats_available', d.seats_available,
        'seats_booked', d.seats_booked,
        'is_active', d.is_active
      )
      ORDER BY d.departure_date
    ),
    '[]'::json
  )
  FROM (
    SELECT *
    FROM tour_departures
    WHERE tour_package_id = tp.id
      AND is_active = true
      AND seats_available > seats_booked
      AND departure_date >= CURRENT_DATE
    ORDER BY departure_date
    LIMIT 5
  ) d
) AS upcoming_departures

      FROM tour_packages tp
      LEFT JOIN tour_categories tc ON tp.category_id = tc.id
      LEFT JOIN tour_package_destinations tpd ON tp.id = tpd.tour_package_id
      LEFT JOIN tour_destinations td ON tpd.destination_id = td.id
      WHERE 1=1
    `;

    const values: any[] = [];
    let paramCount = 1;

    // Apply filters
    if (filters.is_active !== undefined) {
      query += ` AND tp.is_active = $${paramCount}`;
      values.push(filters.is_active);
      paramCount++;
    }

    if (filters.category_id) {
      query += ` AND tp.category_id = $${paramCount}`;
      values.push(filters.category_id);
      paramCount++;
    }

    if (filters.category_slug) {
      query += ` AND tc.slug = $${paramCount}`;
      values.push(filters.category_slug);
      paramCount++;
    }

    if (filters.destination_id) {
      query += ` AND EXISTS (
        SELECT 1 FROM tour_package_destinations 
        WHERE tour_package_id = tp.id AND destination_id = $${paramCount}
      )`;
      values.push(filters.destination_id);
      paramCount++;
    }

    if (filters.destination_slug) {
      query += ` AND EXISTS (
        SELECT 1 FROM tour_package_destinations tpd2
        JOIN tour_destinations td2 ON tpd2.destination_id = td2.id
        WHERE tpd2.tour_package_id = tp.id AND td2.slug = $${paramCount}
      )`;
      values.push(filters.destination_slug);
      paramCount++;
    }

    if (filters.is_featured !== undefined) {
      query += ` AND tp.is_featured = $${paramCount}`;
      values.push(filters.is_featured);
      paramCount++;
    }

    if (filters.is_best_seller !== undefined) {
      query += ` AND tp.is_best_seller = $${paramCount}`;
      values.push(filters.is_best_seller);
      paramCount++;
    }

    if (filters.min_price) {
      query += ` AND tp.base_price >= $${paramCount}`;
      values.push(filters.min_price);
      paramCount++;
    }

    if (filters.max_price) {
      query += ` AND tp.base_price <= $${paramCount}`;
      values.push(filters.max_price);
      paramCount++;
    }

    if (filters.duration_min) {
      query += ` AND tp.duration_days >= $${paramCount}`;
      values.push(filters.duration_min);
      paramCount++;
    }

    if (filters.duration_max) {
      query += ` AND tp.duration_days <= $${paramCount}`;
      values.push(filters.duration_max);
      paramCount++;
    }

    if (filters.search) {
      query += ` AND (
        tp.name ILIKE $${paramCount} 
        OR tp.short_description ILIKE $${paramCount}
        OR tp.detailed_description ILIKE $${paramCount}
      )`;
      values.push(`%${filters.search}%`);
      paramCount++;
    }

    query += `
      GROUP BY tp.id, tc.id
      ORDER BY 
        tp.is_featured DESC,
        tp.is_best_seller DESC,
        tp.created_at DESC
    `;

    if (filters.limit) {
      query += ` LIMIT $${paramCount}`;
      values.push(filters.limit);
      paramCount++;
    }

    if (filters.offset) {
      query += ` OFFSET $${paramCount}`;
      values.push(filters.offset);
    }

    const result = await this.db.query(query, values);

    // Process the results
    const processedRows = result.rows.map((row) => ({
      ...row,
      destinations: row.destinations?.filter((d: any) => d.id !== null) || [],
      upcoming_departures: row.upcoming_departures || [],
    }));

    if (!filters.noCache) {
      await this.cache.set(cacheKey, processedRows, 300);
    }

    return processedRows;
  }

  async findTourPackageById(id: number, includeDetails = false) {
    const cacheKey = `tour_package:${id}:${includeDetails}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    let query = `
      SELECT 
        tp.*,
        tc.name as category_name,
        tc.slug as category_slug,
        ARRAY_AGG(td.name) as destination_names,
        ARRAY_AGG(td.slug) as destination_slugs,
        JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', td.id,
            'name', td.name,
            'slug', td.slug,
            'description', td.description,
            'image_url', td.image_url
          )
        ) as destinations,
        (
  SELECT COALESCE(
    JSON_AGG(
      JSON_BUILD_OBJECT(
        'id', d.id,
        'departure_date', d.departure_date,
        'end_date', d.end_date,
        'seats_available', d.seats_available,
        'seats_booked', d.seats_booked,
        'is_active', d.is_active,
        'cut_off_days', d.cut_off_days,
        'special_notes', d.special_notes
      ) ORDER BY d.departure_date
    ),
    '[]'::json
  )
  FROM (
    SELECT *
    FROM tour_departures
    WHERE tour_package_id = tp.id
      AND is_active = true
      AND departure_date >= CURRENT_DATE
    ORDER BY departure_date
  ) d
) as departures

    `;

    if (includeDetails) {
      query += `,
        (
          SELECT JSON_AGG(
            JSON_BUILD_OBJECT(
              'id', tid.id,
              'day_number', tid.day_number,
              'title', tid.title,
              'description', tid.description,
              'accommodation_type', tid.accommodation_type,
              'meal_plan', tid.meal_plan,
              'activities', tid.activities,
              'distance_covered', tid.distance_covered,
              'images', tid.images
            )
            ORDER BY tid.day_number
          )
          FROM tour_itinerary_days tid
          WHERE tid.tour_package_id = tp.id
        ) as itinerary_days,
        (
  SELECT JSON_AGG(
    JSON_BUILD_OBJECT(
      'id', tr.id,
      'user_id', tr.user_id,
      'rating', tr.rating,
      'title', tr.title,
      'review', tr.review,
      'is_verified', tr.is_verified,
      'created_at', tr.created_at,
      'user_name', u.name
    )
  )
  FROM (
    SELECT *
    FROM tour_reviews
    WHERE tour_package_id = tp.id
      AND is_approved = true
    ORDER BY created_at DESC
    LIMIT 10
  ) tr
  LEFT JOIN users u ON tr.user_id = u.id
) as reviews

      `;
    }

    query += `
      FROM tour_packages tp
      LEFT JOIN tour_categories tc ON tp.category_id = tc.id
      LEFT JOIN tour_package_destinations tpd ON tp.id = tpd.tour_package_id
      LEFT JOIN tour_destinations td ON tpd.destination_id = td.id
      WHERE tp.id = $1
      GROUP BY tp.id, tc.id
    `;

    const result = await this.db.query(query, [id]);

    if (result.rows.length === 0) {
      throw new NotFoundException(`Tour package with ID ${id} not found`);
    }

    const packageData = {
      ...result.rows[0],
      destinations:
        result.rows[0].destinations?.filter((d: any) => d.id !== null) || [],
      departures: result.rows[0].departures || [],
      itinerary_days: result.rows[0].itinerary_days || [],
      reviews: result.rows[0].reviews || [],
    };

    await this.cache.set(cacheKey, packageData, 300);
    return packageData;
  }

  async findTourPackageBySlug(slug: string) {
    const cacheKey = `tour_package:slug:${slug}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    const result = await this.db.query(
      "SELECT id FROM tour_packages WHERE slug = $1",
      [slug],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(`Tour package with slug ${slug} not found`);
    }

    const packageData = await this.findTourPackageById(result.rows[0].id, true);
    await this.cache.set(cacheKey, packageData, 300);
    return packageData;
  }

  // Add this helper method
  private async renameTempDirectory(packageId: number): Promise<void> {
    const tempBasePath = path.join(process.cwd(), "uploads/tour/packages/temp");
    const permanentBasePath = path.join(process.cwd(), "uploads/tour/packages");

    try {
      // Check if temp directory exists
      try {
        await fs.access(tempBasePath);
      } catch {
        this.logger.warn("Temp directory does not exist");
        return;
      }

      // Find temp directories
      const tempDirs = await fs.readdir(tempBasePath);

      if (tempDirs.length === 0) {
        this.logger.warn("No temp directories found");
        return;
      }

      // Use the most recent temp directory (sort by timestamp in name)
      const sortedDirs = tempDirs.sort((a, b) => {
        const aTime = parseInt(a.replace("temp-", "")) || 0;
        const bTime = parseInt(b.replace("temp-", "")) || 0;
        return bTime - aTime; // Most recent first
      });

      const tempDir = sortedDirs[0];
      const tempPath = path.join(tempBasePath, tempDir);
      const permanentPath = path.join(
        permanentBasePath,
        `package-${packageId}`,
      );

      // Check if source exists
      try {
        await fs.access(tempPath);
      } catch {
        this.logger.warn(`Temp directory not found: ${tempPath}`);
        return;
      }

      // Create permanent directory if it doesn't exist
      await fs.mkdir(path.dirname(permanentPath), { recursive: true });

      // Rename directory
      await fs.rename(tempPath, permanentPath);
      this.logger.log(
        `Renamed temp directory: ${tempDir} -> package-${packageId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to rename temp directory for package ${packageId}:`,
        error,
      );
    }
  }
  private async addPackageDestinations(
    packageId: number,
    destinationIds: number[],
  ) {
    const values = destinationIds
      .map(
        (destId, index) =>
          `($${index * 3 + 1}, $${index * 3 + 2}, $${index * 3 + 3})`,
      )
      .join(", ");

    const params = destinationIds.flatMap((destId, index) => [
      packageId,
      destId,
      index,
    ]);

    const query = `
      INSERT INTO tour_package_destinations (tour_package_id, destination_id, display_order)
      VALUES ${values}
      ON CONFLICT (tour_package_id, destination_id) DO NOTHING
    `;

    await this.db.query(query, params);
  }

  async findDepartureById(id: number) {
    const cacheKey = `tour_departure:${id}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    const query = `
      SELECT d.*, tp.name as tour_name, tp.slug as tour_slug
      FROM tour_departures d
      JOIN tour_packages tp ON d.tour_package_id = tp.id
      WHERE d.id = $1
    `;

    const result = await this.db.query(query, [id]);

    if (result.rows.length === 0) {
      throw new NotFoundException(`Departure with ID ${id} not found`);
    }

    await this.cache.set(cacheKey, result.rows[0], 300);
    return result.rows[0];
  }

  async getDepartures(
    tourPackageId: number,
    filters: {
      from_date?: Date;
      to_date?: Date;
      available_only?: boolean;
      is_active?: boolean;
      limit?: number;
    } = {},
  ) {
    let query = `
      SELECT * FROM tour_departures 
      WHERE tour_package_id = $1 
    `;

    const values: any[] = [tourPackageId];
    let paramCount = 2;

    if (filters.is_active !== undefined) {
      query += ` AND is_active = $${paramCount}`;
      values.push(filters.is_active);
      paramCount++;
    } else {
      query += ` AND is_active = true`;
    }

    if (filters.from_date) {
      query += ` AND departure_date >= $${paramCount}`;
      values.push(filters.from_date);
      paramCount++;
    }

    if (filters.to_date) {
      query += ` AND departure_date <= $${paramCount}`;
      values.push(filters.to_date);
      paramCount++;
    }

    if (filters.available_only) {
      query += ` AND seats_available > seats_booked`;
    }

    query += ` ORDER BY departure_date`;

    if (filters.limit) {
      query += ` LIMIT $${paramCount}`;
      values.push(filters.limit);
    }

    const result = await this.db.query(query, values);
    return result.rows;
  }

  async updateDeparture(
    id: number,
    data: {
      departure_date?: Date;
      end_date?: Date;
      seats_available?: number;
      cut_off_days?: number;
      special_notes?: string;
      is_active?: boolean;
    },
  ) {
    await this.findDepartureById(id);

    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    const fields = [
      "departure_date",
      "end_date",
      "seats_available",
      "cut_off_days",
      "special_notes",
      "is_active",
    ];

    fields.forEach((field) => {
      if (data[field] !== undefined) {
        updates.push(`${field} = $${paramCount}`);
        values.push(data[field]);
        paramCount++;
      }
    });

    if (updates.length === 0) {
      throw new BadRequestException("No fields to update");
    }

    updates.push("updated_at = NOW()");

    const query = `
      UPDATE tour_departures 
      SET ${updates.join(", ")}
      WHERE id = $${paramCount}
      RETURNING *
    `;
    values.push(id);

    try {
      const result = await this.db.query(query, values);

      // Clear caches
      const departure = result.rows[0];
      await Promise.all([
        this.cache.del(`tour_departure:${id}`),
        this.cache.del(`tour_package:${departure.tour_package_id}`),
        this.cache.delPattern("tour_packages:*"),
      ]);

      return result.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException(
          "Departure date already exists for this tour package",
        );
      }
      throw error;
    }
  }

  async toggleDepartureActive(id: number) {
    const departure = await this.findDepartureById(id);

    const result = await this.db.query(
      `UPDATE tour_departures 
       SET is_active = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [!departure.is_active, id],
    );

    await Promise.all([
      this.cache.del(`tour_departure:${id}`),
      this.cache.del(`tour_package:${departure.tour_package_id}`),
      this.cache.delPattern("tour_packages:*"),
    ]);

    return result.rows[0];
  }

  async deleteDeparture(id: number) {
    const departure = await this.findDepartureById(id);

    // Check if departure has bookings
    const bookingsCheck = await this.db.query(
      `SELECT COUNT(*) as count FROM tour_bookings 
       WHERE departure_id = $1 
       AND booking_status NOT IN ('CANCELLED', 'REFUNDED')`,
      [id],
    );

    if (parseInt(bookingsCheck.rows[0].count, 10) > 0) {
      throw new ConflictException(
        "Cannot delete departure with active bookings",
      );
    }

    const result = await this.db.query(
      "DELETE FROM tour_departures WHERE id = $1 RETURNING id, tour_package_id",
      [id],
    );

    await Promise.all([
      this.cache.del(`tour_departure:${id}`),
      this.cache.del(`tour_package:${departure.tour_package_id}`),
      this.cache.delPattern("tour_packages:*"),
    ]);

    this.logger.log(`Departure deleted: ID ${id}`);
    return { message: "Departure deleted successfully" };
  }

  // ========== TOUR ITINERARY ==========

  async deleteFileByUrl(fileUrl: string) {
    if (!fileUrl || !fileUrl.startsWith("/uploads/")) return;

    const fullPath = path.join(process.cwd(), fileUrl.replace(/^\/+/, ""));

    if (existsSync(fullPath)) {
      unlinkSync(fullPath);
    }
  }

  private sanitizeImages(images: any): { url: string }[] {
    const results: { url: string }[] = [];

    const walk = (value: any) => {
      if (!value) return;

      // Case 1: real image object
      if (
        typeof value === "object" &&
        typeof value.url === "string" &&
        value.url.startsWith("/uploads/tour/itinerary/")
      ) {
        results.push({ url: value.url });
        return;
      }

      // Case 2: array or array-like → recurse
      if (Array.isArray(value)) {
        value.forEach(walk);
        return;
      }

      // Case 3: object with numeric keys (array-like)
      if (typeof value === "object") {
        Object.values(value).forEach(walk);
      }
    };

    walk(images);
    return results;
  }

  async createItineraryDay(data: {
    tour_package_id: number;
    day_number: number;
    title: string;
    description: string;
    accommodation_type?: string;
    meal_plan?: string;
    activities?: string[];
    distance_covered?: string;
    images?: any[];
    display_order?: number;
  }) {
    await this.findTourPackageById(data.tour_package_id);
    console.log(data.images);

    const sanitizedImages = this.sanitizeImages(data.images);
    console.log(sanitizedImages);

    const query = `
    INSERT INTO tour_itinerary_days (
      tour_package_id, day_number, title, description,
      accommodation_type, meal_plan, activities, distance_covered,
      images, display_order
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    RETURNING *
  `;

    const result = await this.db.query(query, [
      data.tour_package_id,
      data.day_number,
      data.title,
      data.description,
      data.accommodation_type || null,
      data.meal_plan || null,
      data.activities || [],
      data.distance_covered || null,
      JSON.stringify(sanitizedImages),
      data.display_order ?? data.day_number,
    ]);

    await this.cache.del(`tour_package:${data.tour_package_id}`);

    return result.rows[0];
  }

  async getTourItinerary(tourPackageId: number) {
    const query = `
      SELECT * FROM tour_itinerary_days 
      WHERE tour_package_id = $1 
      ORDER BY day_number
    `;

    const result = await this.db.query(query, [tourPackageId]);
    return result.rows;
  }

  async findItineraryDayById(id: number) {
    const result = await this.db.query(
      "SELECT * FROM tour_itinerary_days WHERE id = $1",
      [id],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(`Itinerary day with ID ${id} not found`);
    }

    return result.rows[0];
  }

  async updateItineraryDay(
    id: number,
    data: UpdateItineraryDayDto & { removedImages?: string[] },
  ) {
    const itinerary = await this.findItineraryDayById(id);

    // 1️⃣ Delete removed images safely
    data.removedImages?.forEach((url) => this.deleteFileByUrl(url));

    // 2️⃣ Sanitize images
    const sanitizedImages =
      data.images !== undefined ? this.sanitizeImages(data.images) : undefined;

    const updates: string[] = [];
    const values: any[] = [];
    let i = 1;

    const fields = [
      "day_number",
      "title",
      "description",
      "accommodation_type",
      "meal_plan",
      "activities",
      "distance_covered",
      "images",
      "display_order",
    ];

    for (const field of fields) {
      if (data[field] !== undefined) {
        updates.push(`${field} = $${i}`);

        if (field === "images") {
          values.push(JSON.stringify(sanitizedImages));
        } else {
          values.push(data[field]);
        }
        i++;
      }
    }

    if (!updates.length) {
      throw new BadRequestException("Nothing to update");
    }

    const result = await this.db.query(
      `UPDATE tour_itinerary_days
     SET ${updates.join(", ")}
     WHERE id = $${i}
     RETURNING *`,
      [...values, id],
    );

    await this.cache.del(`tour_package:${itinerary.tour_package_id}`);

    return result.rows[0];
  }

  async deleteItineraryDay(id: number) {
    const itinerary = await this.findItineraryDayById(id);

    const dayFolder = path.join(
      process.cwd(),
      `uploads/tour/itinerary/tour-${itinerary.tour_package_id}/day-${itinerary.day_number}`,
    );

    if (existsSync(dayFolder)) {
      unlinkSync(dayFolder);
    }

    await this.db.query("DELETE FROM tour_itinerary_days WHERE id = $1", [id]);

    await this.cache.del(`tour_package:${itinerary.tour_package_id}`);

    return { message: "Itinerary day and images deleted" };
  }

  // ========== TOUR BOOKINGS ==========

  async createBooking(data: {
    user_id: number;
    tour_package_id: number;
    departure_id: number;
    total_participants: number;
    participants_details: any[];
    special_requirements?: string;
    payment_method?: string;
  }) {
    // Check departure availability
    const departureCheck = await this.db.query(
      `SELECT * FROM tour_departures 
       WHERE id = $1 
       AND is_active = true 
       AND seats_available > seats_booked
       AND departure_date > CURRENT_DATE + cut_off_days`,
      [data.departure_id],
    );

    if (departureCheck.rows.length === 0) {
      throw new BadRequestException(
        "Departure not available or booking deadline passed",
      );
    }

    const departure = departureCheck.rows[0];

    // Check if seats are available
    if (
      departure.seats_available - departure.seats_booked <
      data.total_participants
    ) {
      throw new BadRequestException("Not enough seats available");
    }

    // Get package price
    const packageCheck = await this.db.query(
      `SELECT base_price, discounted_price, is_discount_active 
       FROM tour_packages WHERE id = $1`,
      [data.tour_package_id],
    );

    if (packageCheck.rows.length === 0) {
      throw new NotFoundException("Tour package not found");
    }

    const tourPackage = packageCheck.rows[0];
    const pricePerPerson =
      tourPackage.is_discount_active && tourPackage.discounted_price
        ? tourPackage.discounted_price
        : tourPackage.base_price;

    const totalAmount = pricePerPerson * data.total_participants;
    const finalAmount = totalAmount; // Could apply discounts here

    // Generate booking reference
    const bookingReference = `TOUR${Date.now()}${Math.floor(Math.random() * 1000)}`;

    const query = `
      INSERT INTO tour_bookings (
        booking_reference, user_id, tour_package_id, departure_id,
        total_participants, participants_details, special_requirements,
        package_price_per_person, total_amount, final_amount,
        payment_method, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())
      RETURNING *
    `;

    // Start transaction
    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      // Create booking
      const bookingResult = await client.query(query, [
        bookingReference,
        data.user_id,
        data.tour_package_id,
        data.departure_id,
        data.total_participants,
        JSON.stringify(data.participants_details),
        data.special_requirements || null,
        pricePerPerson,
        totalAmount,
        finalAmount,
        data.payment_method || null,
      ]);

      // Update departure seats
      await client.query(
        `UPDATE tour_departures 
         SET seats_booked = seats_booked + $1, updated_at = NOW()
         WHERE id = $2`,
        [data.total_participants, data.departure_id],
      );

      await client.query("COMMIT");

      // Clear cache
      await Promise.all([
        this.cache.del(`tour_package:${data.tour_package_id}`),
        this.cache.delPattern("tour_packages:*"),
      ]);

      return bookingResult.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async getUserBookings(
    userId: number,
    filters: {
      status?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) {
    let query = `
      SELECT 
        tb.*,
        tp.name as tour_name,
        tp.slug as tour_slug,
        tp.main_image as tour_image,
        d.departure_date,
        d.end_date
      FROM tour_bookings tb
      JOIN tour_packages tp ON tb.tour_package_id = tp.id
      JOIN tour_departures d ON tb.departure_id = d.id
      WHERE tb.user_id = $1
    `;

    const values: any[] = [userId];
    let paramCount = 2;

    if (filters.status) {
      query += ` AND tb.booking_status = $${paramCount}`;
      values.push(filters.status);
      paramCount++;
    }

    query += ` ORDER BY tb.created_at DESC`;

    if (filters.limit) {
      query += ` LIMIT $${paramCount}`;
      values.push(filters.limit);
      paramCount++;
    }

    if (filters.offset) {
      query += ` OFFSET $${paramCount}`;
      values.push(filters.offset);
    }

    const result = await this.db.query(query, values);
    return result.rows;
  }

  async getAllBookings(
    filters: {
      status?: string;
      from_date?: Date;
      to_date?: Date;
      search?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) {
    let query = `
      SELECT 
        tb.*,
        tp.name as tour_name,
        tp.main_image as tour_image,
        d.departure_date,
        d.end_date,
        u.name as user_name,
        u.email as user_email
      FROM tour_bookings tb
      JOIN tour_packages tp ON tb.tour_package_id = tp.id
      JOIN tour_departures d ON tb.departure_id = d.id
      JOIN users u ON tb.user_id = u.id
      WHERE 1=1
    `;

    const values: any[] = [];
    let paramCount = 1;

    if (filters.status) {
      query += ` AND tb.booking_status = $${paramCount}`;
      values.push(filters.status);
      paramCount++;
    }

    if (filters.from_date) {
      query += ` AND tb.created_at >= $${paramCount}`;
      values.push(filters.from_date);
      paramCount++;
    }

    if (filters.to_date) {
      query += ` AND tb.created_at <= $${paramCount}`;
      values.push(filters.to_date);
      paramCount++;
    }

    if (filters.search) {
      query += ` AND (
        tb.booking_reference ILIKE $${paramCount} 
        OR tp.name ILIKE $${paramCount}
        OR u.name ILIKE $${paramCount}
        OR u.email ILIKE $${paramCount}
      )`;
      values.push(`%${filters.search}%`);
      paramCount++;
    }

    query += ` ORDER BY tb.created_at DESC`;

    if (filters.limit) {
      query += ` LIMIT $${paramCount}`;
      values.push(filters.limit);
      paramCount++;
    }

    if (filters.offset) {
      query += ` OFFSET $${paramCount}`;
      values.push(filters.offset);
    }

    const result = await this.db.query(query, values);
    return result.rows;
  }

  async getBookingById(id: number) {
    const query = `
      SELECT 
        tb.*,
        tp.name as tour_name,
        tp.slug as tour_slug,
        tp.main_image as tour_image,
        d.departure_date,
        d.end_date,
        d.seats_available,
        d.seats_booked,
        u.name as user_name,
        u.email as user_email,
        u.phone as user_phone,
        JSON_AGG(
          JSON_BUILD_OBJECT(
            'full_name', tbp.full_name,
            'age', tbp.age,
            'gender', tbp.gender,
            'id_proof_type', tbp.id_proof_type,
            'id_proof_number', tbp.id_proof_number
          )
        ) as participants
      FROM tour_bookings tb
      JOIN tour_packages tp ON tb.tour_package_id = tp.id
      JOIN tour_departures d ON tb.departure_id = d.id
      JOIN users u ON tb.user_id = u.id
      LEFT JOIN tour_booking_participants tbp ON tb.id = tbp.booking_id
      WHERE tb.id = $1
      GROUP BY tb.id, tp.id, d.id, u.id
    `;

    const result = await this.db.query(query, [id]);

    if (result.rows.length === 0) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    return result.rows[0];
  }

  async updateBookingStatus(
    bookingId: number,
    status: string,
    adminId?: number,
    notes?: string,
  ) {
    const validStatuses = ["CONFIRMED", "CANCELLED", "COMPLETED", "REFUNDED"];
    if (!validStatuses.includes(status)) {
      throw new BadRequestException("Invalid booking status");
    }

    const query = `
      UPDATE tour_bookings 
      SET booking_status = $1, admin_notes = $2, updated_at = NOW()
      WHERE id = $3
      RETURNING *
    `;

    const result = await this.db.query(query, [
      status,
      notes || null,
      bookingId,
    ]);

    if (result.rows.length === 0) {
      throw new NotFoundException(`Booking with ID ${bookingId} not found`);
    }

    // If cancelled, release seats
    if (status === "CANCELLED") {
      const booking = result.rows[0];
      await this.db.query(
        `UPDATE tour_departures 
         SET seats_booked = seats_booked - $1, updated_at = NOW()
         WHERE id = $2`,
        [booking.total_participants, booking.departure_id],
      );
    }

    return result.rows[0];
  }

  // ========== SEARCH & FILTER ==========

  async searchTours(searchDto: SearchToursDto) {
    return this.findAllTourPackages(searchDto);
  }

  async getFeaturedTours(limit = 6) {
    const cacheKey = `tour_packages:featured:${limit}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const tours = await this.findAllTourPackages({
      is_active: true,
      is_featured: true,
      limit,
    });

    await this.cache.set(cacheKey, tours, 300);
    return tours;
  }

  // ========== STATS & ANALYTICS ==========

  async getTourStats() {
    const cacheKey = "tour_stats";

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const statsQuery = `
      SELECT 
        (SELECT COUNT(*) FROM tour_packages WHERE is_active = true) as active_tours,
        (SELECT COUNT(*) FROM tour_categories WHERE is_active = true) as active_categories,
        (SELECT COUNT(*) FROM tour_destinations WHERE is_active = true) as active_destinations,
        (SELECT COUNT(*) FROM tour_bookings WHERE booking_status = 'CONFIRMED') as confirmed_bookings,
        (SELECT COUNT(*) FROM tour_bookings WHERE booking_status = 'COMPLETED') as completed_bookings,
        (SELECT COALESCE(SUM(final_amount), 0) FROM tour_bookings WHERE booking_status IN ('CONFIRMED', 'COMPLETED')) as total_revenue
    `;

    const statsResult = await this.db.query(statsQuery);
    const stats = statsResult.rows[0];

    // Get recent bookings
    const recentBookingsQuery = `
      SELECT 
        tb.id, tb.booking_reference, tb.created_at, tb.final_amount, tb.booking_status,
        tp.name as tour_name, u.name as user_name
      FROM tour_bookings tb
      JOIN tour_packages tp ON tb.tour_package_id = tp.id
      JOIN users u ON tb.user_id = u.id
      ORDER BY tb.created_at DESC
      LIMIT 10
    `;

    const recentBookings = await this.db.query(recentBookingsQuery);

    const data = {
      stats,
      recent_bookings: recentBookings.rows,
    };

    await this.cache.set(cacheKey, data, 60); // Cache for 1 minute
    return data;
  }

  // ========== ADDITIONAL HELPERS ==========

  async create(
    createTourPackageDto: CreateTourPackageDto,
    mainImageFile?: Express.Multer.File,
  ) {
    console.log("Main image file received:", {
      hasFile: !!mainImageFile,
      fileKeys: mainImageFile ? Object.keys(mainImageFile) : "none",
      bufferType: mainImageFile?.buffer
        ? typeof mainImageFile.buffer
        : "no buffer",
      path: mainImageFile?.path,
      originalname: mainImageFile?.originalname,
      mimetype: mainImageFile?.mimetype,
      size: mainImageFile?.size,
    });
    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      // Handle main image upload if provided
      let mainImageUrl = createTourPackageDto.main_image;
      if (mainImageFile) {
        // Validate file
        if (!mainImageFile.buffer && !mainImageFile.path) {
          throw new BadRequestException("Main image file is invalid");
        }
        mainImageUrl = await this.uploadAndOptimizeImage(
          mainImageFile,
          "tour-main",
        );
      }

      // Parse array fields from FormData (they come as strings from FormData)
      const parseArrayField = (field: any): any[] => {
        if (!field) return [];
        if (Array.isArray(field)) return field;
        if (typeof field === "string") {
          try {
            // Try to parse as JSON
            return JSON.parse(field);
          } catch {
            // If not JSON, might be comma-separated
            return field
              .split(",")
              .map((item) => item.trim())
              .filter((item) => item);
          }
        }
        return [];
      };

      // Parse destination_ids if they come as comma-separated string
      const destinationIds = createTourPackageDto.destination_ids
        ? Array.isArray(createTourPackageDto.destination_ids)
          ? createTourPackageDto.destination_ids
          : String(createTourPackageDto.destination_ids)
              .split(",")
              .map((id) => parseInt(id.trim()))
              .filter((id) => !isNaN(id))
        : [];

      // Insert tour package
      const query = `
      INSERT INTO tour_packages (
        name, slug, category_id, short_description, detailed_description,
        duration_days, duration_nights, difficulty_level, min_participants,
        max_participants, base_price, discounted_price, is_discount_active,
        commission_percentage, includes, excludes, highlights, itinerary,
        main_image, gallery, is_active, is_featured, is_best_seller,
        meta_title, meta_description, meta_keywords
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 
        $15::text[], $16::text[], $17::text[], $18::jsonb, $19, $20::jsonb,
        $21, $22, $23, $24, $25, $26::text[]
      ) RETURNING *
    `;

      const values = [
        createTourPackageDto.name,
        createTourPackageDto.slug,
        createTourPackageDto.category_id,
        createTourPackageDto.short_description,
        createTourPackageDto.detailed_description,
        createTourPackageDto.duration_days,
        createTourPackageDto.duration_nights,
        createTourPackageDto.difficulty_level || "Easy",
        createTourPackageDto.min_participants || 1,
        createTourPackageDto.max_participants || null,
        createTourPackageDto.base_price,
        createTourPackageDto.discounted_price,
        createTourPackageDto.is_discount_active || false,
        createTourPackageDto.commission_percentage || 0,
        parseArrayField(createTourPackageDto.includes),
        parseArrayField(createTourPackageDto.excludes),
        parseArrayField(createTourPackageDto.highlights),
        parseArrayField(createTourPackageDto.itinerary),
        mainImageUrl,
        JSON.stringify(parseArrayField(createTourPackageDto.gallery)),
        createTourPackageDto.is_active ?? true,
        createTourPackageDto.is_featured || false,
        createTourPackageDto.is_best_seller || false,
        createTourPackageDto.meta_title,
        createTourPackageDto.meta_description,
        parseArrayField(createTourPackageDto.meta_keywords),
      ];

      const result = await client.query(query, values);
      const tourPackage = result.rows[0];

      if (destinationIds && destinationIds.length > 0) {
        await this.linkDestinations(client, tourPackage.id, destinationIds);
      }
      await client.query("COMMIT");

      return await this.findOne(tourPackage.id);
    } catch (error: any) {
      await client.query("ROLLBACK");

      if (error.code === "23505") {
        // Unique violation
        throw new BadRequestException(
          "Tour package with this slug already exists",
        );
      }
      if (error.code === "23503") {
        // Foreign key violation
        throw new BadRequestException("Invalid category or destination");
      }

      this.logger.error("Failed to create tour package:", error);
      throw error;
    } finally {
      client.release();
    }
  }

  async findAll(searchDto: SearchToursDto) {
    try {
      const conditions: string[] = [];
      const values: any[] = [];
      let paramIndex = 1;

      // Build WHERE conditions
      if (searchDto.is_active !== undefined) {
        conditions.push(`tp.is_active = $${paramIndex}`);
        values.push(searchDto.is_active);
        paramIndex++;
      }

      if (searchDto.category_id) {
        conditions.push(`tp.category_id = $${paramIndex}`);
        values.push(searchDto.category_id);
        paramIndex++;
      }

      if (searchDto.category_slug) {
        conditions.push(`tc.slug = $${paramIndex}`);
        values.push(searchDto.category_slug);
        paramIndex++;
      }

      if (searchDto.destination_id) {
        conditions.push(`EXISTS (
          SELECT 1 FROM tour_package_destinations tpd
          WHERE tpd.tour_package_id = tp.id AND tpd.destination_id = $${paramIndex}
        )`);
        values.push(searchDto.destination_id);
        paramIndex++;
      }

      if (searchDto.destination_slug) {
        conditions.push(`EXISTS (
          SELECT 1 FROM tour_package_destinations tpd
          JOIN tour_destinations td ON td.id = tpd.destination_id
          WHERE tpd.tour_package_id = tp.id AND td.slug = $${paramIndex}
        )`);
        values.push(searchDto.destination_slug);
        paramIndex++;
      }

      if (searchDto.is_featured !== undefined) {
        conditions.push(`tp.is_featured = $${paramIndex}`);
        values.push(searchDto.is_featured);
        paramIndex++;
      }

      if (searchDto.is_best_seller !== undefined) {
        conditions.push(`tp.is_best_seller = $${paramIndex}`);
        values.push(searchDto.is_best_seller);
        paramIndex++;
      }

      if (searchDto.min_price !== undefined) {
        conditions.push(
          `COALESCE(tp.discounted_price, tp.base_price) >= $${paramIndex}`,
        );
        values.push(searchDto.min_price);
        paramIndex++;
      }

      if (searchDto.max_price !== undefined) {
        conditions.push(
          `COALESCE(tp.discounted_price, tp.base_price) <= $${paramIndex}`,
        );
        values.push(searchDto.max_price);
        paramIndex++;
      }

      if (searchDto.duration_min !== undefined) {
        conditions.push(`tp.duration_days >= $${paramIndex}`);
        values.push(searchDto.duration_min);
        paramIndex++;
      }

      if (searchDto.duration_max !== undefined) {
        conditions.push(`tp.duration_days <= $${paramIndex}`);
        values.push(searchDto.duration_max);
        paramIndex++;
      }

      if (searchDto.search) {
        conditions.push(`(
          tp.name ILIKE $${paramIndex} OR
          tp.short_description ILIKE $${paramIndex} OR
          tp.detailed_description ILIKE $${paramIndex} OR
          tc.name ILIKE $${paramIndex}
        )`);
        values.push(`%${searchDto.search}%`);
        paramIndex++;
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      // Build ORDER BY
      let orderClause = "ORDER BY tp.created_at DESC";
      if (searchDto.sort_by) {
        const sortField = this.getSortField(searchDto.sort_by);
        const sortOrder =
          searchDto.sort_order?.toUpperCase() === "ASC" ? "ASC" : "DESC";
        orderClause = `ORDER BY ${sortField} ${sortOrder}`;
      }

      // Build LIMIT/OFFSET
      const limitClause = searchDto.limit ? `LIMIT $${paramIndex}` : "";
      if (searchDto.limit) {
        values.push(searchDto.limit);
        paramIndex++;
      }

      const offsetClause = searchDto.offset ? `OFFSET $${paramIndex}` : "";
      if (searchDto.offset) {
        values.push(searchDto.offset);
        paramIndex++;
      }

      const query = `
        SELECT 
          tp.*,
          tc.name as category_name,
          tc.slug as category_slug,
          COALESCE(tr.avg_rating, 0) as average_rating,
          COALESCE(tr.review_count, 0) as review_count
        FROM tour_packages tp
        LEFT JOIN tour_categories tc ON tc.id = tp.category_id
        LEFT JOIN (
          SELECT 
            tour_package_id,
            AVG(rating) as avg_rating,
            COUNT(*) as review_count
          FROM tour_reviews
          WHERE is_verified = true
          GROUP BY tour_package_id
        ) tr ON tr.tour_package_id = tp.id
        ${whereClause}
        ${orderClause}
        ${limitClause}
        ${offsetClause}
      `;

      const result = await this.db.query(query, values);
      return result.rows;
    } catch (error) {
      this.logger.error("Failed to fetch tour packages:", error);
      throw error;
    }
  }

  async findOne(id: number) {
    try {
      const query = `
        WITH package_data AS (
          SELECT 
            tp.*,
            tc.name as category_name,
            tc.slug as category_slug,
            COALESCE(tr.avg_rating, 0) as average_rating,
            COALESCE(tr.review_count, 0) as review_count
          FROM tour_packages tp
          LEFT JOIN tour_categories tc ON tc.id = tp.category_id
          LEFT JOIN (
            SELECT 
              tour_package_id,
              AVG(rating) as avg_rating,
              COUNT(*) as review_count
            FROM tour_reviews
            WHERE is_verified = true
            GROUP BY tour_package_id
          ) tr ON tr.tour_package_id = tp.id
          WHERE tp.id = $1
        ),
        destinations_data AS (
          SELECT 
            td.id,
            td.name,
            td.slug,
            td.description,
            td.image_url
          FROM tour_package_destinations tpd
          JOIN tour_destinations td ON td.id = tpd.destination_id
          WHERE tpd.tour_package_id = $1
          ORDER BY td.name
        ),
        departures_data AS (
          SELECT *
          FROM tour_departures
          WHERE tour_package_id = $1
          AND departure_date >= CURRENT_DATE
          AND is_active = true
          ORDER BY departure_date
        ),
        itinerary_data AS (
          SELECT *
          FROM tour_itinerary_days
          WHERE tour_package_id = $1
          ORDER BY day_number
        ),
        reviews_data AS (
          SELECT 
            tr.*,
            u.name as user_name
          FROM tour_reviews tr
          LEFT JOIN users u ON u.id = tr.user_id
          WHERE tr.tour_package_id = $1
          AND tr.is_verified = true
          ORDER BY tr.created_at DESC
          LIMIT 10
        )
        SELECT 
          pd.*,
          COALESCE(json_agg(DISTINCT dd.*) FILTER (WHERE dd.id IS NOT NULL), '[]') as destinations,
          COALESCE(json_agg(DISTINCT dp.*) FILTER (WHERE dp.id IS NOT NULL), '[]') as departures,
          COALESCE(json_agg(DISTINCT it.*) FILTER (WHERE it.id IS NOT NULL), '[]') as itinerary_days,
          COALESCE(json_agg(DISTINCT rv.*) FILTER (WHERE rv.id IS NOT NULL), '[]') as reviews
        FROM package_data pd
        LEFT JOIN destinations_data dd ON true
        LEFT JOIN departures_data dp ON true
        LEFT JOIN itinerary_data it ON true
        LEFT JOIN reviews_data rv ON true
        GROUP BY 
          pd.id, pd.name, pd.slug, pd.category_id, pd.category_name, pd.category_slug,
          pd.short_description, pd.detailed_description, pd.duration_days, pd.duration_nights,
          pd.difficulty_level, pd.min_participants, pd.max_participants, pd.base_price,
          pd.discounted_price, pd.is_discount_active, pd.commission_percentage, pd.includes,
          pd.excludes, pd.highlights, pd.itinerary, pd.main_image, pd.gallery, pd.is_active,
          pd.is_featured, pd.is_best_seller, pd.meta_title, pd.meta_description,
          pd.meta_keywords, pd.created_at, pd.updated_at, pd.average_rating, pd.review_count
      `;

      const result = await this.db.query(query, [id]);

      if (result.rows.length === 0) {
        throw new NotFoundException(`Tour package with ID ${id} not found`);
      }

      return result.rows[0];
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error(`Failed to fetch tour package ${id}:`, error);
      throw error;
    }
  }

  async findBySlug(slug: string) {
    try {
      const query = `SELECT id FROM tour_packages WHERE slug = $1`;
      const result = await this.db.query(query, [slug]);

      if (result.rows.length === 0) {
        throw new NotFoundException(
          `Tour package with slug "${slug}" not found`,
        );
      }

      return await this.findOne(result.rows[0].id);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error(`Failed to fetch tour package by slug ${slug}:`, error);
      throw error;
    }
  }

  async update(
    id: number,
    updateTourPackageDto: UpdateTourPackageDto,
    mainImageFile?: Express.Multer.File,
  ) {
    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      // Check if tour exists
      const checkQuery = `SELECT id FROM tour_packages WHERE id = $1`;
      const checkResult = await client.query(checkQuery, [id]);

      if (checkResult.rows.length === 0) {
        throw new NotFoundException(`Tour package with ID ${id} not found`);
      }

      // Handle main image upload if provided
      if (mainImageFile) {
        const mainImageUrl = await this.uploadAndOptimizeImage(
          mainImageFile,
          "tour-main",
        );
        updateTourPackageDto.main_image = mainImageUrl;
      }

      // Parse array fields from FormData (they come as strings)
      const parseArrayField = (field: any): any[] => {
        if (!field) return [];
        if (Array.isArray(field)) return field;
        if (typeof field === "string") {
          try {
            // Try to parse as JSON (from FormData)
            return JSON.parse(field);
          } catch {
            // If not JSON, might be comma-separated or single value
            return field
              .split(",")
              .map((item) => item.trim())
              .filter((item) => item);
          }
        }
        return [];
      };

      // Parse all array fields in the DTO
      const arrayFields = [
        "includes",
        "excludes",
        "highlights",
        "destination_ids",
        "meta_keywords",
        "itinerary",
        "gallery",
      ];

      const parsedDto: any = { ...updateTourPackageDto };

      arrayFields.forEach((field) => {
        if (parsedDto[field] !== undefined) {
          parsedDto[field] = parseArrayField(parsedDto[field]);
        }
      });

      // Build dynamic update query
      const updateFields: string[] = [];
      const values: any[] = [];
      let paramIndex = 1;

      Object.entries(parsedDto).forEach(([key, value]) => {
        if (value !== undefined) {
          // Handle special cases for array/json fields
          if (
            ["includes", "excludes", "highlights", "meta_keywords"].includes(
              key,
            )
          ) {
            updateFields.push(`${key} = $${paramIndex}::text[]`);
            values.push(value || []);
          } else if (["itinerary", "gallery"].includes(key)) {
            updateFields.push(`${key} = $${paramIndex}::jsonb`);
            values.push(JSON.stringify(value || []));
          } else if (key === "destination_ids") {
            // Skip destination_ids here, handle separately
            return;
          } else {
            updateFields.push(`${key} = $${paramIndex}`);
            values.push(value);
          }
          paramIndex++;
        }
      });

      if (updateFields.length > 0) {
        updateFields.push("updated_at = NOW()");

        const updateQuery = `
        UPDATE tour_packages 
        SET ${updateFields.join(", ")}
        WHERE id = $${paramIndex}
        RETURNING *
      `;
        values.push(id);

        await client.query(updateQuery, values);
      }

      // Update destinations if provided
      if (parsedDto.destination_ids !== undefined) {
        await this.updateDestinations(client, id, parsedDto.destination_ids);
      }

      await client.query("COMMIT");

      return await this.findOne(id);
    } catch (error: any) {
      await client.query("ROLLBACK");

      if (error.code === "23505") {
        throw new BadRequestException(
          "Tour package with this slug already exists",
        );
      }
      if (error.code === "23503") {
        throw new BadRequestException("Invalid category or destination");
      }

      this.logger.error(`Failed to update tour package ${id}:`, error);
      throw error;
    } finally {
      client.release();
    }
  }

  async remove(id: number) {
    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      // Check for active bookings
      const bookingCheck = await client.query(
        `SELECT COUNT(*) as count FROM tour_bookings WHERE tour_package_id = $1 AND status NOT IN ('cancelled', 'completed')`,
        [id],
      );

      if (parseInt(bookingCheck.rows[0].count) > 0) {
        throw new BadRequestException(
          "Cannot delete tour package with active bookings",
        );
      }

      // Soft delete (set is_active = false) instead of hard delete
      const result = await client.query(
        `UPDATE tour_packages SET is_active = false, updated_at = NOW() WHERE id = $1 RETURNING id`,
        [id],
      );

      if (result.rows.length === 0) {
        throw new NotFoundException(`Tour package with ID ${id} not found`);
      }

      await client.query("COMMIT");
      return { message: "Tour package deactivated successfully", id };
    } catch (error) {
      await client.query("ROLLBACK");

      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      this.logger.error(`Failed to delete tour package ${id}:`, error);
      throw error;
    } finally {
      client.release();
    }
  }

  // Add this helper function
  private parseGalleryField(galleryField: any): string[] {
    if (!galleryField) return [];

    if (Array.isArray(galleryField)) {
      return galleryField.map((item) =>
        typeof item === "string" ? item : JSON.stringify(item),
      );
    }

    if (typeof galleryField === "string") {
      try {
        const parsed = JSON.parse(galleryField);
        if (Array.isArray(parsed)) {
          return parsed.map((item) =>
            typeof item === "string" ? item : JSON.stringify(item),
          );
        }
        // If it's a single string URL, wrap in array
        return [galleryField];
      } catch {
        // If not valid JSON, treat as single URL
        return [galleryField];
      }
    }

    // If it's an object or something else, return empty
    return [];
  }

  // Then update the updateGallery method:
  async updateGallery(id: number, galleryImages: Express.Multer.File[]) {
    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      // Check if tour exists
      const checkQuery = `SELECT id, gallery FROM tour_packages WHERE id = $1`;
      const checkResult = await client.query(checkQuery, [id]);

      if (checkResult.rows.length === 0) {
        throw new NotFoundException(`Tour package with ID ${id} not found`);
      }

      // Use helper to parse gallery
      const currentGallery = this.parseGalleryField(
        checkResult.rows[0].gallery,
      );

      // Log for debugging
      this.logger.debug(`Current gallery for tour ${id}:`, {
        raw: checkResult.rows[0].gallery,
        parsed: currentGallery,
        type: typeof checkResult.rows[0].gallery,
      });

      const newGalleryUrls: string[] = [];

      // Process each uploaded image
      for (const imageFile of galleryImages) {
        const imageUrl = await this.uploadAndOptimizeImage(
          imageFile,
          "tour-gallery",
        );
        newGalleryUrls.push(imageUrl);
      }

      // Combine with existing gallery
      const updatedGallery = [...currentGallery, ...newGalleryUrls];

      // Update gallery
      await client.query(
        `UPDATE tour_packages SET gallery = $1::jsonb, updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(updatedGallery), id],
      );

      await client.query("COMMIT");

      return {
        message: "Gallery updated successfully",
        newImages: newGalleryUrls,
        totalImages: updatedGallery.length,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      this.logger.error(`Failed to update gallery for tour ${id}:`, error);
      throw error;
    } finally {
      client.release();
    }
  }

  async removeGalleryImage(id: number, imageIndex: number) {
    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      // Get current gallery
      const result = await client.query(
        `SELECT gallery FROM tour_packages WHERE id = $1`,
        [id],
      );

      if (result.rows.length === 0) {
        throw new NotFoundException(`Tour package with ID ${id} not found`);
      }

      const gallery = result.rows[0].gallery || [];

      if (imageIndex < 0 || imageIndex >= gallery.length) {
        throw new BadRequestException("Invalid image index");
      }

      // Remove image from gallery
      const updatedGallery = gallery.filter((_, index) => index !== imageIndex);

      await client.query(
        `UPDATE tour_packages SET gallery = $1::jsonb, updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(updatedGallery), id],
      );

      await client.query("COMMIT");

      return {
        message: "Image removed from gallery",
        removedImage: gallery[imageIndex],
        remainingImages: updatedGallery.length,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      this.logger.error(
        `Failed to remove gallery image for tour ${id}:`,
        error,
      );
      throw error;
    } finally {
      client.release();
    }
  }

  async getStats() {
    try {
      const query = `
        WITH tour_stats AS (
          SELECT 
            COUNT(*) FILTER (WHERE is_active = true) as active_tours,
            COUNT(DISTINCT category_id) FILTER (WHERE is_active = true) as active_categories
          FROM tour_packages
        ),
        destination_stats AS (
          SELECT COUNT(DISTINCT destination_id) as active_destinations
          FROM tour_package_destinations tpd
          JOIN tour_packages tp ON tp.id = tpd.tour_package_id
          WHERE tp.is_active = true
        ),
        booking_stats AS (
          SELECT 
            COUNT(*) FILTER (WHERE status IN ('confirmed', 'paid')) as confirmed_bookings,
            COUNT(*) FILTER (WHERE status = 'completed') as completed_bookings,
            COALESCE(SUM(final_amount) FILTER (WHERE status IN ('completed', 'confirmed', 'paid')), 0) as total_revenue
          FROM tour_bookings
          WHERE created_at >= DATE_TRUNC('month', CURRENT_DATE)
        ),
        recent_bookings AS (
          SELECT 
            tb.id,
            tb.booking_reference,
            tb.created_at,
            tb.final_amount,
            tp.name as tour_name,
            u.name as user_name
          FROM tour_bookings tb
          JOIN tour_packages tp ON tp.id = tb.tour_package_id
          JOIN users u ON u.id = tb.user_id
          WHERE tb.status IN ('confirmed', 'paid')
          ORDER BY tb.created_at DESC
          LIMIT 10
        )
        SELECT 
          json_build_object(
            'active_tours', ts.active_tours,
            'active_categories', ts.active_categories,
            'active_destinations', ds.active_destinations,
            'confirmed_bookings', bs.confirmed_bookings,
            'completed_bookings', bs.completed_bookings,
            'total_revenue', bs.total_revenue
          ) as stats,
          COALESCE(json_agg(rb.* ORDER BY rb.created_at DESC), '[]') as recent_bookings
        FROM tour_stats ts
        CROSS JOIN destination_stats ds
        CROSS JOIN booking_stats bs
        CROSS JOIN recent_bookings rb
        GROUP BY ts.active_tours, ts.active_categories, ds.active_destinations, 
                 bs.confirmed_bookings, bs.completed_bookings, bs.total_revenue
      `;

      const result = await this.db.query(query);
      return result.rows[0] || { stats: {}, recent_bookings: [] };
    } catch (error) {
      this.logger.error("Failed to fetch tour stats:", error);
      throw error;
    }
  }

  private async linkDestinations(
    client: any,
    tourPackageId: number,
    destinationIds: number[],
  ) {
    // Remove existing destinations
    await client.query(
      `DELETE FROM tour_package_destinations WHERE tour_package_id = $1`,
      [tourPackageId],
    );

    // Insert new destinations
    for (const destinationId of destinationIds) {
      await client.query(
        `INSERT INTO tour_package_destinations (tour_package_id, destination_id) VALUES ($1, $2)`,
        [tourPackageId, destinationId],
      );
    }
  }

  private async updateDestinations(
    client: any,
    tourPackageId: number,
    destinationIds: number[],
  ) {
    // Remove existing destinations
    await client.query(
      `DELETE FROM tour_package_destinations WHERE tour_package_id = $1`,
      [tourPackageId],
    );

    // Insert new destinations if provided
    if (destinationIds.length > 0) {
      for (const destinationId of destinationIds) {
        await client.query(
          `INSERT INTO tour_package_destinations (tour_package_id, destination_id) VALUES ($1, $2)`,
          [tourPackageId, destinationId],
        );
      }
    }
  }
  private async uploadAndOptimizeImage(
    file: Express.Multer.File,
    prefix: string,
  ): Promise<string> {
    const fs = require("fs").promises;
    const path = require("path");

    // Generate unique filename with webp extension
    const timestamp = Date.now();
    const randomString = Math.random().toString(36).substring(7);
    const filename = `${prefix}-${timestamp}-${randomString}.webp`;

    // Define paths - CORRECTED: use "tour" not "tours"
    const tourDir = "./uploads/tour"; // Changed from "./uploads/tours"
    const absoluteTourDir = path.resolve(tourDir);
    const absoluteFilePath = path.join(absoluteTourDir, filename);

    try {
      // Ensure directory exists
      await fs.mkdir(absoluteTourDir, { recursive: true });

      // Write file
      if (file.buffer) {
        await fs.writeFile(absoluteFilePath, file.buffer);
      } else if (file.path) {
        // Copy from multer's temp location
        const tempData = await fs.readFile(file.path);
        await fs.writeFile(absoluteFilePath, tempData);
      }

      // Queue optimization with absolute path
      await this.imageOptimizationService.optimizeImageInBackground(
        absoluteFilePath,
        file.size || 0,
      );

      // Return the relative URL path for database
      return `/uploads/tour/${filename}`; // Changed from "/uploads/tours/"
    } catch (error) {
      this.logger.error("Failed to upload image:", error);
      throw new BadRequestException("Failed to upload image");
    }
  }
  private getSortField(sortBy: string): string {
    const sortMap: Record<string, string> = {
      price: "COALESCE(tp.discounted_price, tp.base_price)",
      duration: "tp.duration_days",
      rating: "COALESCE(tr.avg_rating, 0)",
      created: "tp.created_at",
      updated: "tp.updated_at",
      name: "tp.name",
    };
    return sortMap[sortBy] || "tp.created_at";
  }
  async handleDestinationImageUpload(
    file: Express.Multer.File,
  ): Promise<string> {
    const uploadDir = path.join(
      process.cwd(),
      "uploads",
      "tour",
      "destinations",
    );

    // Create directory if it doesn't exist
    if (!existsSync(uploadDir)) {
      mkdirSync(uploadDir, { recursive: true });
    }

    // Generate unique filename with webp extension
    const timestamp = Date.now();
    const randomString = Math.random().toString(36).substring(7);
    const fileName = `${timestamp}-${randomString}.webp`;
    const filePath = path.join(uploadDir, fileName);

    try {
      // OPTIMIZE IMAGE IMMEDIATELY
      await this.optimizeDestinationImage(file, filePath);

      // Queue for additional background optimization if needed
      await this.imageOptimizationService.optimizeImageInBackground(
        filePath,
        file.size,
      );

      // Return the relative URL path for database
      return `/uploads/tour/destinations/${fileName}`;
    } catch (error) {
      this.logger.error(
        "Failed to upload and optimize destination image:",
        error,
      );
      // Fallback: save original
      await fs.writeFile(filePath, file.buffer);
      return `/uploads/tour/destinations/${fileName}`;
    }
  }

  // Add this optimization method
  private async optimizeDestinationImage(
    file: Express.Multer.File,
    outputPath: string,
  ): Promise<void> {
    try {
      await sharp(file.buffer)
        .resize({
          width: 1200,
          height: 800,
          fit: "cover",
          withoutEnlargement: true,
        })
        .webp({
          quality: 80,
          effort: 4, // Better compression
        })
        .toFile(outputPath);

      this.logger.log(`Image optimized and saved as WebP: ${outputPath}`);
    } catch (error) {
      this.logger.error("Image optimization failed:", error);
      throw error;
    }
  }
  async deleteDestinationImage(imageUrl: string): Promise<void> {
    try {
      // Extract filename from URL
      const fileName = path.basename(imageUrl);
      const filePath = path.join(
        process.cwd(),
        "uploads",
        "tour",
        "destinations",
        fileName,
      );

      // Also check for any cached/resized versions
      const baseName = path.parse(fileName).name;
      const uploadDir = path.join(
        process.cwd(),
        "uploads",
        "tour",
        "destinations",
      );

      // Delete all versions of this image
      if (existsSync(uploadDir)) {
        const files = await fs.readdir(uploadDir);

        for (const file of files) {
          if (file.includes(baseName) || file === fileName) {
            const fullPath = path.join(uploadDir, file);
            if (existsSync(fullPath)) {
              await fs.unlink(fullPath);
              this.logger.log(`Deleted image file: ${fullPath}`);
            }
          }
        }
      }

      // Clear CDN cache if you're using one
      await this.clearImageCache(imageUrl);
    } catch (error) {
      this.logger.error(`Error deleting destination image ${imageUrl}:`, error);
    }
  }

  // Add cache clearing method
  private async clearImageCache(imageUrl: string): Promise<void> {
    try {
      // Clear Redis cache for this image
      await this.cache.delPattern(`*${imageUrl}*`);

      // If using a CDN, add purge request here
      // Example: await this.cdnService.purge(imageUrl);
    } catch (error) {
      this.logger.warn(`Failed to clear image cache for ${imageUrl}:`, error);
    }
  }
  // Also update your deleteDestination method to handle image deletion
  async deleteDestination(id: number) {
    const destination = await this.findDestinationById(id);

    // Check if destination is used in any tour
    const toursCheck = await this.db.query(
      `SELECT COUNT(*) as count FROM tour_package_destinations 
     WHERE destination_id = $1`,
      [id],
    );

    if (parseInt(toursCheck.rows[0].count, 10) > 0) {
      throw new ConflictException(
        "Cannot delete destination used in tour packages",
      );
    }

    // Delete main image if exists
    if (destination.image_url) {
      await this.deleteDestinationImage(destination.image_url);
    }

    // Delete gallery images
    if (destination.gallery && Array.isArray(destination.gallery)) {
      for (const imageUrl of destination.gallery) {
        await this.deleteDestinationImage(imageUrl);
      }
    }

    const result = await this.db.query(
      "DELETE FROM tour_destinations WHERE id = $1 RETURNING id, name",
      [id],
    );

    // Clear all caches
    await this.clearDestinationCaches(id);

    // Also clear any tour caches that might reference this destination
    await this.cache.delPattern("tour_packages:*");

    this.logger.log(`Destination deleted: ${result.rows[0].name}`);
    return { message: "Destination deleted successfully" };
  }
}
