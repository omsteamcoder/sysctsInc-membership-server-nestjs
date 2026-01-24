import { Injectable, Logger, NotFoundException,BadRequestException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";

export interface ProfileData {
  // User table fields
  id: number;
  name: string;
  email: string;
  mobile: string;
  pan_number: string;
  whatsapp_number?: string;

  // Profile table fields
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  dob?: string;
  gender?: string;
  profile_picture?: string;
  marital_status?: string;
  nationality?: string;
  crypto_wallet?: string;
  crypto_exchange?: string;
  wallet_locked?: boolean;
  exchange_locked?: boolean;
  membership_type?: string;
  plan_id?: number;
  plan_validity?: string;

  // Calculated/computed fields
  is_membership_active?: boolean;
  role_name?: string;
  email_verified?: boolean;
  mobile_verified?: boolean;
  legacy_user_flag?: boolean;
}

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);
  private readonly FULL_PROFILE_SQL = `
  SELECT 
    -- User fields
    u.id,
    u.name,
    u.email,
    u.mobile,
    u.pan_number,
    u.whatsapp_number,
    u.email_verified,
    u.mobile_verified,
    u.legacy_user_flag,
    u.created_at,
    u.updated_at,
    
    -- Role
    r.name as role_name,
    
    -- Profile fields
    COALESCE(p.address, '') as address,
    COALESCE(p.city, '') as city,
    COALESCE(p.state, '') as state,
    COALESCE(p.country, 'India') as country,
    COALESCE(p.pincode, '') as pincode,
    p.dob as dob,
    COALESCE(p.gender, '') as gender,
    COALESCE(p.profile_picture, '') as profile_picture,
    COALESCE(p.marital_status, '') as marital_status,
    COALESCE(p.nationality, 'Indian') as nationality,
    COALESCE(p.crypto_wallet, '') as crypto_wallet,
    COALESCE(p.crypto_exchange, '') as crypto_exchange,
    COALESCE(p.wallet_locked, false) as wallet_locked,
    COALESCE(p.exchange_locked, false) as exchange_locked,
    COALESCE(p.membership_type, '') as membership_type,
    COALESCE(p.plan_id, 0) as plan_id,
    p.plan_validity as plan_validity,

    CASE 
      WHEN p.plan_validity IS NOT NULL AND p.plan_validity > NOW()
      THEN true
      ELSE false
    END as is_membership_active

  FROM users u
  LEFT JOIN roles r ON u.role_id = r.id
  LEFT JOIN profile p ON u.id = p.user_id
  WHERE u.id = $1
`;
  // Define all profile fields for consistency across methods
  private readonly profileFields = [
    "address",
    "city",
    "state",
    "country",
    "pincode",
    "membership_type",
    "plan_id",
    "plan_validity",
    "crypto_wallet",
    "crypto_exchange",
    "dob",
    "gender",
    "profile_picture",
    "marital_status",
    "nationality",
    "wallet_locked",
    "exchange_locked",
  ];
  private async getFullProfileFresh(userId: number): Promise<ProfileData> {
    const result = await this.db.query(this.FULL_PROFILE_SQL, [userId]);

    if (result.rows.length === 0) {
      throw new NotFoundException("User not found");
    }

    const profile = result.rows[0];

    if (profile.dob) {
      profile.dob = new Date(profile.dob).toISOString().split("T")[0];
    }

    if (profile.plan_validity) {
      profile.plan_validity = new Date(profile.plan_validity).toISOString();
    }

    return profile;
  }

  private async invalidateProfileCache(userId: number) {
    await this.cache.del(`full_profile:${userId}`);
  }
  private readonly userFields = ["mobile", "pan_number", "whatsapp_number"];
  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
  ) {}

  async getFullProfile(userId: number): Promise<ProfileData> {
    const cacheKey = `full_profile:${userId}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    const fresh = await this.getFullProfileFresh(userId);
    await this.cache.set(cacheKey, fresh, 300);
    return fresh;
  }

  async updateProfile(
    userId: number,
    updateData: Partial<ProfileData>,
  ): Promise<ProfileData> {
    return this.createOrUpdate(userId, updateData);
  }
  async getByUserId(userId: number) {
    return this.getFullProfile(userId);
  }

  async createOrUpdate(userId: number, data: Partial<ProfileData>) {
    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      /* =======================
       1️⃣ UPDATE USERS TABLE
    ======================== */
      const userUpdateData: Record<string, any> = {};
      this.userFields.forEach((field) => {
        if (data[field] !== undefined) {
          userUpdateData[field] = data[field];
        }
      });

      if (Object.keys(userUpdateData).length > 0) {
        const keys = Object.keys(userUpdateData);
        const values = keys.map((k) => userUpdateData[k]);

        const setClause = keys.map((k, i) => `${k} = $${i + 1}`).join(", ");

        await client.query(
          `
        UPDATE users
        SET ${setClause}, updated_at = NOW()
        WHERE id = $${keys.length + 1}
        `,
          [...values, userId],
        );
      }

      /* =======================
       2️⃣ UPSERT PROFILE TABLE
    ======================== */
      const profileUpdateData: Record<string, any> = {};
      this.profileFields.forEach((field) => {
        if (data[field] !== undefined) {
          profileUpdateData[field] = data[field];
        }
      });

      if (Object.keys(profileUpdateData).length > 0) {
        const keys = Object.keys(profileUpdateData);
        const values = keys.map((k) => profileUpdateData[k]);

        const insertCols = ["user_id", ...keys];
        const insertVals = [userId, ...values];

        const placeholders = insertCols.map((_, i) => `$${i + 1}`).join(", ");

        const updateSet = keys.map((k, i) => `${k} = $${i + 2}`).join(", ");

        await client.query(
          `
        INSERT INTO profile (${insertCols.join(", ")})
        VALUES (${placeholders})
        ON CONFLICT (user_id)
        DO UPDATE SET ${updateSet}, updated_at = NOW()
        `,
          insertVals,
        );
      }

      await client.query("COMMIT");

      /* =======================
       3️⃣ CACHE SAFE RETURN
    ======================== */
      await this.invalidateProfileCache(userId);

      const fresh = await this.getFullProfileFresh(userId);
      await this.cache.set(`full_profile:${userId}`, fresh, 300);

      return fresh;
    } catch (error) {
      await client.query("ROLLBACK");
      this.logger.error(`Error updating profile for user ${userId}`, error);
      throw error;
    } finally {
      client.release();
    }
  }

  async update(userId: number, data: any) {
    // The createOrUpdate logic handles the 'upsert' safely
    return this.createOrUpdate(userId, data);
  }

  async delete(userId: number) {
    if (!userId || isNaN(userId)) {
      throw new BadRequestException("Invalid user ID");
    }

    await this.db.query(`DELETE FROM profile WHERE user_id = $1`, [userId]);
    await this.invalidateProfileCache(userId);
    return { deleted: true, user_id: userId };
  }

  async getAllWithProfiles() {
    const cacheKey = "profiles:all";
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    const res = await this.db.query(`
      SELECT 
        u.id as user_id, u.name, u.email, u.mobile, u.role_id,
        r.name as role_name, u.legacy_user_flag, u.created_at as user_created,
        p.*
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN profile p ON u.id = p.user_id
      ORDER BY u.id
    `);

    const mapped = res.rows.map((row) => ({
      user_id: row.user_id,
      user_info: {
        name: row.name,
        email: row.email,
        mobile: row.mobile,
        role: row.role_name,
        legacy_user: row.legacy_user_flag,
        created_at: row.user_created,
      },
      profile: {
        ...row,
        id: undefined, // remove joined IDs to avoid confusion
        user_id: undefined,
      },
    }));

    await this.cache.set(cacheKey, mapped, 60);
    return mapped;
  }
}
