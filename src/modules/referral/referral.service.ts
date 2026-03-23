import { Injectable, BadRequestException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";

@Injectable()
export class ReferralService {
  constructor(private readonly db: PostgresService) {}

  // 🟢 Get referral link
  async getReferralLink(userId: number) {
    const code = `REF${userId}`;

    return {
      referralCode: code,
      referralLink: `https://yourapp.com/ref/${code}`,
    };
  }

  // 🟢 Add commission via referral
  async addReferralCommission(referralCode: string, amount: number) {
    // Extract userId from code (REF123 → 123)
    const userId = Number(referralCode.replace("REF", ""));

    if (!userId) {
      throw new BadRequestException("Invalid referral code");
    }

    const commission = amount * 0.1; // 10%

    await this.db.query("BEGIN");

    try {
      // 1️⃣ Add transaction
      await this.db.query(
        `INSERT INTO wallet_transactions (user_id, amount, type, source)
         VALUES ($1, $2, 'credit', 'referral')`,
        [userId, commission],
      );

      // 2️⃣ Update earned balance
      await this.db.query(
        `UPDATE profile 
         SET earned_balance = COALESCE(earned_balance, 0) + $1
         WHERE user_id = $2`,
        [commission, userId],
      );

      await this.db.query("COMMIT");

      return {
        message: "Referral commission added",
        commission,
      };
    } catch (e) {
      await this.db.query("ROLLBACK");
      throw e;
    }
  }
}