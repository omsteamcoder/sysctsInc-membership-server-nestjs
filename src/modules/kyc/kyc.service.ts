import { Injectable, BadRequestException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";

@Injectable()
export class KycService {
  constructor(private readonly db: PostgresService) {}

async submitKyc(userId: number) {
  // 1️⃣ Check required fields
  const user = await this.db.query(
    `
    SELECT pan_number, aadhaar_number, account_number
    FROM users
    WHERE id = $1
    `,
    [userId]
  );

  const u = user.rows[0];

  if (!u.pan_number || !u.aadhaar_number || !u.account_number) {
    throw new BadRequestException(
      "Complete PAN, Aadhaar and Bank details before submitting KYC"
    );
  }

  // 2️⃣ Mark as submitted (use bank_verified = false as pending)
  await this.db.query(
    `UPDATE users SET bank_verified = false WHERE id = $1`,
    [userId]
  );

  return { message: "KYC submitted successfully" };
}
  async approveKyc(userId: number, adminId: number) {
    await this.db.query(
      `UPDATE profile 
       SET kyc_status = 'verified',
           kyc_verified_at = NOW(),
           kyc_verified_by = $2
       WHERE user_id = $1`,
      [userId, adminId],
    );

    return { message: "KYC approved" };
  }

  async rejectKyc(userId: number, reason: string) {
    await this.db.query(
      `UPDATE profile 
       SET kyc_status = 'rejected',
           kyc_rejected_reason = $2
       WHERE user_id = $1`,
      [userId, reason],
    );

    return { message: "KYC rejected" };
  }

  async unlockKyc(userId: number) {
    await this.db.query(
      `UPDATE profile SET kyc_status = 'draft' WHERE user_id = $1`,
      [userId],
    );

    return { message: "KYC unlocked" };
  }
}