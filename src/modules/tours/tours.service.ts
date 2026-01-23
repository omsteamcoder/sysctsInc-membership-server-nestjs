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

@Injectable()
export class ToursService {
  private readonly logger = new Logger(ToursService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
  ) {}

  // ========== TOUR CATEGORIES ==========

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
  }) {
    const query = `
      INSERT INTO tour_destinations (
        name, slug, state, description, highlights, best_time_to_visit,
        image_url, gallery, is_popular, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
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
    ]);

    await this.cache.delPattern("tour_destinations:*");
    return result.rows[0];
  }

  async findAllDestinations(
    filters: {
      is_active?: boolean;
      is_popular?: boolean;
      state?: string;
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

    query += " ORDER BY name";

    const result = await this.db.query(query, values);
    return result.rows;
  }

  // ========== TOUR PACKAGES ==========

  async createTourPackage(createTourPackageDto: CreateTourPackageDto) {
    // Check if category exists
    const categoryCheck = await this.db.query(
      "SELECT id FROM tour_categories WHERE id = $1 AND is_active = true",
      [createTourPackageDto.category_id],
    );

    if (categoryCheck.rows.length === 0) {
      throw new NotFoundException("Tour category not found or inactive");
    }

    const query = `
      INSERT INTO tour_packages (
        name, slug, category_id, short_description, detailed_description,
        duration_days, duration_nights, difficulty_level, min_participants, max_participants,
        base_price, discounted_price, is_discount_active, commission_percentage,
        includes, excludes, highlights, itinerary,
        main_image, gallery, is_active, is_featured, is_best_seller,
        meta_title, meta_description, meta_keywords,
        created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15, $16, $17, $18,
        $19, $20, $21, $22, $23, $24, $25, $26,
        NOW(), NOW()
      ) RETURNING *
    `;

    try {
      const result = await this.db.query(query, [
        createTourPackageDto.name,
        createTourPackageDto.slug,
        createTourPackageDto.category_id,
        createTourPackageDto.short_description || null,
        createTourPackageDto.detailed_description || null,
        createTourPackageDto.duration_days,
        createTourPackageDto.duration_nights,
        createTourPackageDto.difficulty_level || "Easy",
        createTourPackageDto.min_participants || 1,
        createTourPackageDto.max_participants || null,
        createTourPackageDto.base_price,
        createTourPackageDto.discounted_price || null,
        createTourPackageDto.is_discount_active || false,
        createTourPackageDto.commission_percentage || 0,
        createTourPackageDto.includes || [],
        createTourPackageDto.excludes || [],
        createTourPackageDto.highlights || [],
        JSON.stringify(createTourPackageDto.itinerary || []),
        createTourPackageDto.main_image || null,
        JSON.stringify(createTourPackageDto.gallery || []),
        createTourPackageDto.is_active !== undefined
          ? createTourPackageDto.is_active
          : true,
        createTourPackageDto.is_featured || false,
        createTourPackageDto.is_best_seller || false,
        createTourPackageDto.meta_title || null,
        createTourPackageDto.meta_description || null,
        createTourPackageDto.meta_keywords || [],
      ]);

      // Add destinations if provided
      if (
        createTourPackageDto.destination_ids &&
        createTourPackageDto.destination_ids.length > 0
      ) {
        const packageId = result.rows[0].id;
        await this.addPackageDestinations(
          packageId,
          createTourPackageDto.destination_ids,
        );
      }

      await this.cache.delPattern("tour_packages:*");
      this.logger.log(`Tour package created: ${createTourPackageDto.name}`);
      return await this.findTourPackageById(result.rows[0].id, true);
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException("Tour package slug already exists");
      }
      this.logger.error("Error creating tour package:", error);
      throw error;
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
        ARRAY_AGG(td.name) as destination_names,
        ARRAY_AGG(td.slug) as destination_slugs,
        JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', td.id,
            'name', td.name,
            'slug', td.slug,
            'image_url', td.image_url
          )
        ) as destinations,
        (
          SELECT JSON_AGG(
            JSON_BUILD_OBJECT(
              'id', d.id,
              'departure_date', d.departure_date,
              'end_date', d.end_date,
              'seats_available', d.seats_available,
              'seats_booked', d.seats_booked,
              'is_active', d.is_active
            )
          )
          FROM tour_departures d
          WHERE d.tour_package_id = tp.id 
          AND d.is_active = true
          AND d.seats_available > d.seats_booked
          AND d.departure_date >= CURRENT_DATE
          ORDER BY d.departure_date
          LIMIT 5
        ) as upcoming_departures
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
          SELECT JSON_AGG(
            JSON_BUILD_OBJECT(
              'id', d.id,
              'departure_date', d.departure_date,
              'end_date', d.end_date,
              'seats_available', d.seats_available,
              'seats_booked', d.seats_booked,
              'is_active', d.is_active,
              'cut_off_days', d.cut_off_days,
              'special_notes', d.special_notes
            )
          )
          FROM tour_departures d
          WHERE d.tour_package_id = tp.id 
          AND d.is_active = true
          AND d.departure_date >= CURRENT_DATE
          ORDER BY d.departure_date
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
            ORDER BY tr.created_at DESC
            LIMIT 10
          )
          FROM tour_reviews tr
          LEFT JOIN users u ON tr.user_id = u.id
          WHERE tr.tour_package_id = tp.id 
          AND tr.is_approved = true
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

  async updateTourPackage(id: number, updateDto: UpdateTourPackageDto) {
    await this.findTourPackageById(id);

    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    const fields = [
      "name",
      "slug",
      "category_id",
      "short_description",
      "detailed_description",
      "duration_days",
      "duration_nights",
      "difficulty_level",
      "min_participants",
      "max_participants",
      "base_price",
      "discounted_price",
      "is_discount_active",
      "commission_percentage",
      "includes",
      "excludes",
      "highlights",
      "itinerary",
      "main_image",
      "gallery",
      "is_active",
      "is_featured",
      "is_best_seller",
      "meta_title",
      "meta_description",
      "meta_keywords",
    ];

    fields.forEach((field) => {
      if (updateDto[field] !== undefined) {
        if (
          ["includes", "excludes", "highlights", "meta_keywords"].includes(
            field,
          )
        ) {
          updates.push(`${field} = $${paramCount}`);
          values.push(updateDto[field]);
        } else if (["itinerary", "gallery"].includes(field)) {
          updates.push(`${field} = $${paramCount}`);
          values.push(JSON.stringify(updateDto[field]));
        } else {
          updates.push(`${field} = $${paramCount}`);
          values.push(updateDto[field]);
        }
        paramCount++;
      }
    });

    if (updates.length === 0) {
      throw new BadRequestException("No fields to update");
    }

    updates.push("updated_at = NOW()");

    const query = `
      UPDATE tour_packages 
      SET ${updates.join(", ")}
      WHERE id = $${paramCount}
      RETURNING *
    `;
    values.push(id);

    try {
      const result = await this.db.query(query, values);

      // Update destinations if provided
      if (updateDto.destination_ids) {
        // Remove existing destinations
        await this.db.query(
          "DELETE FROM tour_package_destinations WHERE tour_package_id = $1",
          [id],
        );

        // Add new destinations
        if (updateDto.destination_ids.length > 0) {
          await this.addPackageDestinations(id, updateDto.destination_ids);
        }
      }

      // Clear cache
      await Promise.all([
        this.cache.del(`tour_package:${id}`),
        this.cache.del(`tour_package:slug:${result.rows[0].slug}`),
        this.cache.delPattern("tour_packages:*"),
      ]);

      return await this.findTourPackageById(id, true);
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException("Tour package slug already exists");
      }
      throw error;
    }
  }

  async deleteTourPackage(id: number) {
    await this.findTourPackageById(id);

    // Check for existing bookings
    const bookingsCheck = await this.db.query(
      `SELECT COUNT(*) as count FROM tour_bookings 
       WHERE tour_package_id = $1 
       AND booking_status NOT IN ('CANCELLED', 'REFUNDED')`,
      [id],
    );

    if (parseInt(bookingsCheck.rows[0].count, 10) > 0) {
      throw new ConflictException(
        "Cannot delete tour package with active bookings",
      );
    }

    const result = await this.db.query(
      "DELETE FROM tour_packages WHERE id = $1 RETURNING id, name, slug",
      [id],
    );

    await Promise.all([
      this.cache.del(`tour_package:${id}`),
      this.cache.del(`tour_package:slug:${result.rows[0].slug}`),
      this.cache.delPattern("tour_packages:*"),
    ]);

    this.logger.log(`Tour package deleted: ${result.rows[0].name}`);
    return { message: "Tour package deleted successfully" };
  }

  async togglePackageActive(id: number) {
    const packageData = await this.findTourPackageById(id);

    const result = await this.db.query(
      `UPDATE tour_packages 
       SET is_active = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [!packageData.is_active, id],
    );

    await Promise.all([
      this.cache.del(`tour_package:${id}`),
      this.cache.del(`tour_package:slug:${packageData.slug}`),
      this.cache.delPattern("tour_packages:*"),
    ]);

    return result.rows[0];
  }

  async togglePackageFeatured(id: number) {
    const packageData = await this.findTourPackageById(id);

    const result = await this.db.query(
      `UPDATE tour_packages 
       SET is_featured = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [!packageData.is_featured, id],
    );

    await Promise.all([
      this.cache.del(`tour_package:${id}`),
      this.cache.delPattern("tour_packages:*"),
    ]);

    return result.rows[0];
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

  async getDepartures(
    tourPackageId: number,
    filters: {
      from_date?: Date;
      to_date?: Date;
      available_only?: boolean;
      limit?: number;
    } = {},
  ) {
    let query = `
      SELECT * FROM tour_departures 
      WHERE tour_package_id = $1 
      AND is_active = true
    `;

    const values: any[] = [tourPackageId];
    let paramCount = 2;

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
        (SELECT COALESCE(SUM(final_amount), 0) FROM tour_bookings WHERE booking_status = 'CONFIRMED') as total_revenue
    `;

    const statsResult = await this.db.query(statsQuery);
    const stats = statsResult.rows[0];

    // Get recent bookings
    const recentBookingsQuery = `
      SELECT 
        tb.id, tb.booking_reference, tb.created_at, tb.final_amount,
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
}
