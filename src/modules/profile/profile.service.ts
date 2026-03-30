import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
  ConflictException,
  HttpException,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";
import * as fs from "fs";
import * as path from "path";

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
    u.aadhaar_number,
    u.whatsapp_number,
    u.email_verified,
    u.mobile_verified,
    u.legacy_user_flag,
    u.created_at,
    u.updated_at,


    u.account_number,
    u.is_rba_member,
u.account_holder_name,
u.bank_name,
u.branch,
u.ifsc_code,
u.swift_code,
u.upi_id,
u.erupee_id,
u.bank_verified,
u.wallet_verified,
    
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
    COALESCE(p.kyc_status, 'draft') as kyc_status,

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


    // ✅ Profile completeness check
const isProfileComplete =
  profile.pan_number &&
  profile.aadhaar_number &&
  profile.account_number;

// ✅ Action flags
const actions = {
  update_profile: true,
  submit_kyc: isProfileComplete && profile.kyc_status === "draft",
take_membership: profile.kyc_status === "verified" && !profile.is_membership_active,
take_rba: profile.is_membership_active && !profile.is_rba_member,
};

// Attach to response
profile.is_profile_complete = !!isProfileComplete;
profile.actions = actions;

profile.is_rba_active = !!profile.is_rba_member;

    if (profile.dob) {
      profile.dob = new Date(profile.dob).toISOString().split("T")[0];
    }

    if (profile.plan_validity) {
      profile.plan_validity = new Date(profile.plan_validity).toISOString();
    }

    return profile;
  }
  private getDuplicateMessage(error: any): string {
    switch (error.constraint) {
      case "users_email_key":
        return "Email address already exists.";

      case "users_mobile_key":
        return "Mobile number already exists.";

      case "users_individual_no_key":
        return "User ID already exists. Please try again.";

      case "profile_user_id_key":
        return "Profile already exists for this user.";

      default:
        // Fallback using detail if available
        if (error.detail) {
          return error.detail;
        }
        return "Duplicate data detected.";
    }
  }

  private async invalidateProfileCache(userId: number) {
    await this.cache.del(`full_profile:${userId}`);
  }
  private readonly userFields = [
  "mobile",
  "pan_number",
  "aadhaar_number",   // ✅ ADD THIS
  "whatsapp_number",

  "account_number",
  "account_holder_name",
  "bank_name",
  "branch",
  "ifsc_code",
  "swift_code",
  "upi_id",
  "erupee_id"
];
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

    // 🔒 KYC LOCK CHECK (ADD HERE)
const profileCheck = await this.db.query(
  `SELECT kyc_status FROM profile WHERE user_id = $1`,
  [userId]
);

const isVerified = profileCheck.rows[0]?.kyc_status === "verified";

if (isVerified) {
  const restrictedFields = [
    "pan_number",
    "aadhaar_number",
    "account_number",
    "account_holder_name",
    "bank_name",
    "ifsc_code"
  ];

  const tryingToUpdateRestricted = Object.keys(data).some((key) =>
    restrictedFields.includes(key)
  );

  if (tryingToUpdateRestricted) {
    throw new BadRequestException(
      "KYC verified. Cannot update PAN, Aadhaar or Bank details."
    );
  }
}



    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      let didUpdateSomething = false;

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

        const result = await client.query(
          `
        UPDATE users
        SET ${setClause}, updated_at = NOW()
        WHERE id = $${keys.length + 1}
        `,
          [...values, userId],
        );

        if (result.rowCount === 0) {
          throw new NotFoundException("User not found or not updated.");
        }

        didUpdateSomething = true;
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

        const result = await client.query(
          `
        INSERT INTO profile (${insertCols.join(", ")})
        VALUES (${placeholders})
        ON CONFLICT (user_id)
        DO UPDATE SET ${updateSet}, updated_at = NOW()
        RETURNING id
        `,
          insertVals,
        );

        if (result.rowCount === 0) {
          throw new NotFoundException("Profile not created or updated.");
        }

        didUpdateSomething = true;
      }

      /* =======================
       3️⃣ NOTHING UPDATED? FAIL
    ======================== */
      if (!didUpdateSomething) {
        throw new BadRequestException("No valid fields provided for update.");
      }

      await client.query("COMMIT");

      /* =======================
       4️⃣ CACHE SAFE RETURN
    ======================== */
      await this.invalidateProfileCache(userId);

      const fresh = await this.getFullProfileFresh(userId);
      await this.cache.set(`full_profile:${userId}`, fresh, 300);

      return fresh;
    } catch (error: any) {
      await client.query("ROLLBACK");

      // ✅ Preserve HttpExceptions
      if (error instanceof HttpException) {
        throw error;
      }

      if (error.code === "23505") {
        const message = this.getDuplicateMessage(error);
        throw new ConflictException(message);
      }

      this.logger.error(`Error updating profile for user ${userId}`, error);
      throw new InternalServerErrorException("Failed to update profile.");
    } finally {
      client.release();
    }
  }

  async update(userId: number, data: any) {
    if (!data || Object.keys(data).length === 0) {
      throw new BadRequestException("No data provided for update.");
    }

    const userExists = await this.db.query(
      `SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [userId],
    );

    if (userExists.rowCount === 0) {
      throw new NotFoundException("User not found.");
    }

    return this.createOrUpdate(userId, data);
  }

  async softDeleteProfile(userId: number) {
    const res = await this.db.query(
      `
    UPDATE profile
    SET deleted_at = NOW()
    WHERE user_id = $1 AND deleted_at IS NULL
    RETURNING id
    `,
      [userId],
    );

    if (!res.rowCount) {
      throw new NotFoundException("Profile not found or already deleted");
    }

    await this.cache.del("profiles:all:active");
    await this.cache.del("profiles:all:with_deleted");

    return { success: true };
  }
  async restoreProfile(userId: number) {
    const res = await this.db.query(
      `
    UPDATE profile
    SET deleted_at = NULL
    WHERE user_id = $1 AND deleted_at IS NOT NULL
    RETURNING id
    `,
      [userId],
    );

    if (!res.rowCount) {
      throw new NotFoundException("Profile not found or not deleted");
    }

    await this.cache.del("profiles:all:active");
    await this.cache.del("profiles:all:with_deleted");

    return { success: true };
  }

  async hardDeleteProfile(userId: number) {
    await this.db.query(`DELETE FROM profile WHERE user_id = $1`, [userId]);

    await this.cache.delPattern("profiles:*");

    return { success: true };
  }
  async getDeletedProfiles() {
    const res = await this.db.query(`
    SELECT
      p.id,
      p.user_id,
      u.name,
      u.email,
      p.deleted_at
    FROM profile p
    JOIN users u ON u.id = p.user_id
    WHERE p.deleted_at IS NOT NULL
    ORDER BY p.deleted_at DESC
  `);

    return res.rows;
  }
  async getDeletedUsersWithProfiles() {
    const res = await this.db.query(`
    SELECT
      u.id            AS user_id,
      u.name,
      u.email,
      u.mobile,
      u.deleted_at    AS user_deleted_at,

      p.id            AS profile_id,
      p.city,
      p.country,
      p.deleted_at    AS profile_deleted_at

    FROM users u
    LEFT JOIN profile p ON p.user_id = u.id
    WHERE u.deleted_at IS NOT NULL
    ORDER BY u.deleted_at DESC
  `);

    return res.rows.map((row) => ({
      user: {
        id: row.user_id,
        name: row.name,
        email: row.email,
        mobile: row.mobile,
        deleted_at: row.user_deleted_at,
        is_deleted: true,
      },
      profile: row.profile_id
        ? {
            id: row.profile_id,
            city: row.city,
            country: row.country,
            deleted_at: row.profile_deleted_at,
            is_deleted: !!row.profile_deleted_at,
          }
        : null,
    }));
  }
  async delete(userId: number) {
    if (!userId || isNaN(userId)) {
      throw new BadRequestException("Invalid user ID");
    }

    await this.db.query(`DELETE FROM profile WHERE user_id = $1`, [userId]);
    await this.invalidateProfileCache(userId);
    return { deleted: true, user_id: userId };
  }

  async getAllWithProfiles(includeDeleted = false) {
    const cacheKey = includeDeleted
      ? "profiles:all:with_deleted"
      : "profiles:all:active";

    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    const res = await this.db.query(`
  SELECT
    u.id            AS user_id,
    u.name          AS user_name,
    u.email         AS user_email,
    u.mobile        AS user_mobile,
    u.created_at    AS user_created_at,
    u.deleted_at    AS user_deleted_at,
    u.legacy_user_flag,
    r.name          AS role_name,

    p.id            AS profile_id,
    p.city,
    p.state,
    p.country,
    p.crypto_wallet,
    p.plan_id,
    p.plan_validity,
    p.deleted_at    AS profile_deleted_at

  FROM users u
  LEFT JOIN roles r ON r.id = u.role_id
  LEFT JOIN profile p
    ON p.user_id = u.id
    AND p.deleted_at IS NULL

  WHERE u.deleted_at IS NULL

  ORDER BY u.id
`);

    const mapped = res.rows.map((row) => ({
      user: {
        id: row.user_id,
        name: row.user_name,
        email: row.user_email,
        mobile: row.user_mobile,
        role: row.role_name,
        legacy_user_flag: row.legacy_user_flag,
        created_at: row.user_created_at,
        deleted_at: row.user_deleted_at,
        is_deleted: !!row.user_deleted_at,
      },
      profile: row.profile_id
        ? {
            id: row.profile_id,
            city: row.city,
            state: row.state,
            country: row.country,
            crypto_wallet: row.crypto_wallet,
            plan_id: row.plan_id,
            plan_validity: row.plan_validity,
            deleted_at: row.profile_deleted_at,
            is_deleted: !!row.profile_deleted_at,
          }
        : null,
    }));

    await this.cache.set(cacheKey, mapped, 60);
    return mapped;
  }
async updateProfilePicture(userId: number, file: Express.Multer.File) {
  // 1️⃣ Get current profile
  const profile = await this.getFullProfile(userId);

  // 2️⃣ Delete old picture if exists
  if (profile.profile_picture) {
    const oldImagePath = path.join(
      process.cwd(),
      "uploads/profile",
      path.basename(profile.profile_picture), // remove any leading path
    );

    if (fs.existsSync(oldImagePath)) {
      fs.unlinkSync(oldImagePath);
      console.log("Old profile picture deleted:", oldImagePath);
    } else {
      console.log("Old profile picture not found:", oldImagePath);
    }
  }

  // 3️⃣ Update DB with new filename
  await this.db.query(
    `UPDATE public.profile SET profile_picture = $1 WHERE user_id = $2`,
    [file.filename, userId],
  );

  return {
    url: `/uploads/profile/${file.filename}`,
    filename: file.filename,
  };
}

}