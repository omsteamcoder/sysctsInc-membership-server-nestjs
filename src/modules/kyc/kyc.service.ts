import { Injectable, BadRequestException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";

@Injectable()
export class KycService {
  constructor(
  private readonly db: PostgresService,
  private readonly cache: RedisCacheService, // 🔥 ADD THIS
) {}

  // =========================
  // 🟢 USER: Submit KYC
  // =========================

 





async submitKyc(userId: number) {
  // 1️⃣ Fetch
  const result = await this.db.query(
    `
    SELECT 
      u.pan_number,
      u.aadhaar_number,
      u.account_number,
      u.ifsc_code,
      p.kyc_status
    FROM users u
    JOIN profile p ON u.id = p.user_id
    WHERE u.id = $1
    `,
    [userId]
  );
await this.cache.del(`profile:${userId}`); // 🔥 ADD

  if (result.rows.length === 0) {
    throw new BadRequestException("User profile not found");
  }

  const user = result.rows[0];

  // 2️⃣ Validate
  if (
    !user.pan_number ||
    !user.aadhaar_number ||
    !user.account_number ||
    !user.ifsc_code
  ) {
    throw new BadRequestException(
      "Complete PAN, Aadhaar and Bank details before submitting KYC"
    );
  }

  const status = user.kyc_status?.toLowerCase();

  if (status === "pending") {
    throw new BadRequestException("KYC already submitted");
  }

  if (status === "verified") {
    throw new BadRequestException("KYC already verified");
  }

  // 3️⃣ Update
// ✅ 3️⃣ Ensure profile exists
const checkProfile = await this.db.query(
  `SELECT id FROM profile WHERE user_id = $1`,
  [userId]
);
await this.cache.del(`profile:${userId}`); // 🔥 ADD

if (checkProfile.rows.length === 0) {
  await this.db.query(
    `
    INSERT INTO profile (user_id, kyc_status, created_at)
    VALUES ($1, 'draft', NOW())
    `,
    [userId]
  );
}

// ✅ 4️⃣ Update → pending
// ✅ 3️⃣ Update → pending (STRICT)
const update = await this.db.query(
  `
  UPDATE profile
  SET kyc_status = 'pending',
      updated_at = NOW()
  WHERE user_id = $1
  RETURNING kyc_status
  `,
 
  [userId]
);
await this.cache.del(`profile:${userId}`); // 🔥 ADD
// after UPDATE query

// 🚨 IMPORTANT: ensure update actually happened
if (update.rowCount === 0) {
  console.error("❌ KYC UPDATE FAILED for user:", userId);
  throw new BadRequestException("KYC submission failed");
}

console.log("✅ KYC UPDATED TO PENDING for user:", userId);

// 🚨 IMPORTANT (debug safety)
if (update.rowCount === 0) {
  throw new BadRequestException("Profile not found. Cannot submit KYC");
}

  return {
    success: true,
    message: "KYC submitted",
    kyc_status: "pending",
  };
}
















  // =========================
  // 🔵 ADMIN: Approve KYC
  // =========================

async approveKyc(userId: number, adminId: number) {
  const result = await this.db.query(
    `SELECT kyc_status FROM profile WHERE user_id = $1`,
    [userId]
  );

  if (result.rows.length === 0) {
    throw new BadRequestException("Profile not found");
  }

  const status = result.rows[0].kyc_status?.toLowerCase();

  if (status === "verified") {
    throw new BadRequestException("Already verified");
  }

  if (status !== "pending") {
    throw new BadRequestException("KYC must be pending");
  }

  await this.db.query(
    `
    UPDATE profile 
    SET kyc_status = 'verified',
        kyc_verified_at = NOW(),
        kyc_verified_by = $2,
        updated_at = NOW()
    WHERE user_id = $1
    `,
    [userId, adminId]
  );
await this.cache.del(`profile:${userId}`); // 🔥 ADD
  return {
    success: true,
    message: "KYC approved",
    kyc_status: "verified",
  };
}









async getPendingKyc() {
  const result = await this.db.query(
    `
    SELECT 
      u.id,
      u.name,
      u.email,
      u.mobile,

      -- KYC identity
      u.pan_number,
      u.aadhaar_number,

      -- Bank details (IMPORTANT)
      u.account_number,
      u.account_holder_name,
      u.bank_name,
      u.branch,
      u.ifsc_code,
      u.swift_code,
      u.upi_id,

      -- Status
      p.kyc_status,
      p.updated_at

    FROM users u
    JOIN profile p ON u.id = p.user_id
    WHERE p.kyc_status = 'pending'
    ORDER BY p.updated_at DESC
    `
  );

  return result.rows;
}
 

async getApprovedKyc() {
  const result = await this.db.query(
    `
    SELECT u.id, u.name, u.email,
           p.kyc_status, p.kyc_verified_at
    FROM users u
    JOIN profile p ON u.id = p.user_id
    WHERE p.kyc_status = 'verified'
    `
  );

  return result.rows;
  
}

async getRejectedKyc() {
  const result = await this.db.query(
    `
    SELECT u.id, u.name, u.email,
           p.kyc_status, p.kyc_rejected_reason
    FROM users u
    JOIN profile p ON u.id = p.user_id
    WHERE p.kyc_status = 'rejected'
    `
  );

  return result.rows;
}


  // =========================
  // 🔴 ADMIN: Reject KYC
  // =========================


async rejectKyc(userId: number, adminId: number, reason: string) {
  if (!reason || !reason.trim()) {
    throw new BadRequestException("Reason required");
  }

  const result = await this.db.query(
    `SELECT kyc_status FROM profile WHERE user_id = $1`,
    [userId]
  );

  if (result.rows.length === 0) {
    throw new BadRequestException("Profile not found");
  }

  const status = result.rows[0].kyc_status?.toLowerCase();

  if (status === "verified") {
    throw new BadRequestException("Cannot reject verified KYC");
  }

  if (status !== "pending") {
    throw new BadRequestException("Only pending KYC can be rejected");
  }

  await this.db.query(
    `
    UPDATE profile 
    SET kyc_status = 'rejected',
        kyc_rejected_reason = $2,
        kyc_rejected_at = NOW(),
        kyc_rejected_by = $3,
        updated_at = NOW()
    WHERE user_id = $1
    `,
    [userId, reason.trim(), adminId]
  );

  return {
    success: true,
    message: "KYC rejected",
    kyc_status: "rejected",
  };
}



















  // =========================
  // 🟡 ADMIN: Unlock KYC
  // =========================
async unlockKyc(userId: number, adminId: number) {
  const result = await this.db.query(
    `SELECT kyc_status FROM profile WHERE user_id = $1`,
    [userId]
  );

  if (result.rows.length === 0) {
    throw new BadRequestException("Profile not found");
  }

  const status = result.rows[0].kyc_status?.toLowerCase();

  // ❌ Don't allow unlock after verified
  if (status === "verified") {
    throw new BadRequestException("Cannot unlock verified KYC");
  }

  // ✅ Update → draft
  await this.db.query(
    `
    UPDATE profile 
    SET kyc_status = 'draft',
        updated_at = NOW()
    WHERE user_id = $1
    `,
    [userId]
  );

  return {
    success: true,
    message: "KYC unlocked. User can edit and resubmit.",
    kyc_status: "draft",
  };
}
}