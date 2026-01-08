import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService
  ) {}

  async getByUserId(userId: number) {
    const cacheKey = `user_profile:${userId}`;

    try {
      // Try to fetch from cache
      const cached = await this.cache.get(cacheKey);
      if (cached) {
        this.logger.debug(`Cache HIT for ${cacheKey}`);
        return cached;
      }

      // Fetch from DB with user details
      const res = await this.db.query(
        `SELECT 
          p.*,
          u.full_name,
          u.email,
          u.mobile,
          u.role_id,
          r.name as role_name,
          u.legacy_user_flag
        FROM profile p
        LEFT JOIN users u ON p.user_id = u.id
        LEFT JOIN roles r ON u.role_id = r.id
        WHERE p.user_id = $1`,
        [userId]
      );

      if (!res.rows[0]) {
        // Return minimal profile if not exists
        const userRes = await this.db.query(
          `SELECT 
            u.full_name,
            u.email,
            u.mobile,
            u.role_id,
            r.name as role_name,
            u.legacy_user_flag
          FROM users u
          LEFT JOIN roles r ON u.role_id = r.id
          WHERE u.id = $1`,
          [userId]
        );

        if (!userRes.rows[0]) {
          throw new NotFoundException(`User with ID ${userId} not found`);
        }

        const minimalProfile = {
          user_id: userId,
          ...userRes.rows[0],
          address: null,
          city: null,
          state: null,
          country: null,
          pincode: null,
          membership_type: null,
          package_id: null,
          package_validity: null,
          crypto_wallet: null,
          crypto_exchange: null,
          created_at: null,
          updated_at: null,
        };

        // Store in cache
        await this.cache.set(cacheKey, minimalProfile, 300);
        return minimalProfile;
      }

      // Store in cache
      await this.cache.set(cacheKey, res.rows[0], 300);
      this.logger.debug(`Cache SET for ${cacheKey}`);

      return res.rows[0];
    } catch (error) {
      this.logger.error(`Error in ProfileService.getByUserId(${userId}):`, error);
      throw error;
    }
  }

  async createOrUpdate(userId: number, data: any) {
    try {
      // Check if user exists
      const userCheck = await this.db.query(
        `SELECT id FROM users WHERE id = $1`,
        [userId]
      );

      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${userId} not found`);
      }

      // Prepare data for upsert - REMOVED educational fields
      const fields = [
        'address', 'city', 'state', 'country', 'pincode',
        'membership_type', 'package_id', 'package_validity',
        'crypto_wallet', 'crypto_exchange'
      ];

      const values: any[] = [userId];
      const updateParts: string[] = [];
      let paramCount = 2;

      fields.forEach(field => {
        if (data[field] !== undefined) {
          values.push(data[field]);
          updateParts.push(`${field} = $${paramCount}`);
          paramCount++;
        } else {
          values.push(null);
        }
      });

      // Build SQL for upsert
      const sql = `
        INSERT INTO profile (user_id, ${fields.join(', ')})
        VALUES ($1, ${fields.map((_, i) => `$${i + 2}`).join(', ')})
        ON CONFLICT (user_id) DO UPDATE
        SET ${updateParts.join(', ')}, updated_at = NOW()
        RETURNING *
      `;

      const res = await this.db.query(sql, values);

      // Clear cache
      await this.cache.del(`user_profile:${userId}`);

      this.logger.log(`Profile for user ${userId} updated successfully`);
      return res.rows[0];
    } catch (error) {
      this.logger.error(`Error in ProfileService.createOrUpdate(${userId}):`, error);
      throw error;
    }
  }

  async update(userId: number, data: any) {
    try {
      // Check if profile exists
      const profileCheck = await this.db.query(
        `SELECT 1 FROM profile WHERE user_id = $1`,
        [userId]
      );

      if (profileCheck.rows.length === 0) {
        // Create profile if not exists
        return this.createOrUpdate(userId, data);
      }

      const fields = Object.keys(data).filter(key => data[key] !== undefined);
      
      if (fields.length === 0) {
        return this.getByUserId(userId);
      }

      const params: any[] = [];
      const setStr = fields
        .map((field, idx) => {
          params.push(data[field]);
          return `${field}=$${idx + 1}`;
        })
        .join(',');

      params.push(userId);

      const query = `
        UPDATE profile 
        SET ${setStr}, updated_at = NOW() 
        WHERE user_id = $${fields.length + 1} 
        RETURNING *
      `;

      const res = await this.db.query(query, params);
      
      // Clear cache
      await this.cache.del(`user_profile:${userId}`);

      this.logger.log(`Profile for user ${userId} updated successfully`);
      return res.rows[0];
    } catch (error) {
      this.logger.error(`Error in ProfileService.update(${userId}):`, error);
      throw error;
    }
  }

  async delete(userId: number) {
    try {
      await this.db.query(`DELETE FROM profile WHERE user_id = $1`, [userId]);
      
      // Clear cache
      await this.cache.del(`user_profile:${userId}`);

      this.logger.log(`Profile for user ${userId} deleted successfully`);
      return { deleted: true, user_id: userId };
    } catch (error) {
      this.logger.error(`Error in ProfileService.delete(${userId}):`, error);
      throw error;
    }
  }

  async getAllWithProfiles() {
    try {
      const res = await this.db.query(`
        SELECT 
          u.id as user_id,
          u.full_name,
          u.email,
          u.mobile,
          u.role_id,
          r.name as role_name,
          u.legacy_user_flag,
          u.created_at as user_created,
          p.*
        FROM users u
        LEFT JOIN roles r ON u.role_id = r.id
        LEFT JOIN profile p ON u.id = p.user_id
        ORDER BY u.id
      `);

      return res.rows.map(row => ({
        user_id: row.user_id,
        user_info: {
          full_name: row.full_name,
          email: row.email,
          mobile: row.mobile,
          role: row.role_name,
          legacy_user: row.legacy_user_flag,
          created_at: row.user_created,
        },
        profile: {
          address: row.address,
          city: row.city,
          state: row.state,
          country: row.country,
          pincode: row.pincode,
          membership_type: row.membership_type,
          package_id: row.package_id,
          package_validity: row.package_validity,
          crypto_wallet: row.crypto_wallet,
          crypto_exchange: row.crypto_exchange,
          created_at: row.created_at,
          updated_at: row.updated_at,
        }
      }));
    } catch (error) {
      this.logger.error("Error in ProfileService.getAllWithProfiles():", error);
      throw error;
    }
  }
}