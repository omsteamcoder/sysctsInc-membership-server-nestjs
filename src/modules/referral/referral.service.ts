import { Injectable, BadRequestException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class ReferralService {
  constructor(
    private readonly db: PostgresService,
    private readonly config: ConfigService
  ) {}

  // 🔗 Get referral link (ONLY for RBA users)
  async getReferralLink(userId: number) {
    const user = await this.db.query(
      `SELECT referral_code, is_rba_member FROM users WHERE id = $1`,
      [userId]
    );

    const u = user.rows[0];

    if (!u || !u.is_rba_member) {
      throw new BadRequestException("Only RBA users can access referral link");
    }

    const appUrl = this.config.get<string>("APP_URL");

    return {
      referralCode: u.referral_code,
      referralLink: `${appUrl}/register?ref=${u.referral_code}`,
    };
  }

  // 💰 Add commission
  async addReferralCommission(data: {
    referralCode: string;
    amount: number;
    sourceType: "membership" | "product" | "package";
    sourceId?: number;
    fromUserId: number;
  }) {
    const { referralCode, amount, sourceType, sourceId, fromUserId } = data;

    const refUser = await this.db.query(
      `SELECT id FROM users WHERE referral_code = $1`,
      [referralCode]
    );

    if (!refUser.rows.length) {
      throw new BadRequestException("Invalid referral code");
    }

    const referrerId = refUser.rows[0].id;

    let percentage = 0;
    if (sourceType === "membership") percentage = 0.1;
    if (sourceType === "package") percentage = 0.08;
    if (sourceType === "product") percentage = 0.05;

    const commission = amount * percentage;

    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      await client.query(
        `
        INSERT INTO commissions (user_id, from_user_id, amount, source_type, source_id)
        VALUES ($1, $2, $3, $4, $5)
        `,
        [referrerId, fromUserId, commission, sourceType, sourceId || null]
      );

      await client.query(
        `
        INSERT INTO wallet_transactions (user_id, amount, type, source)
        VALUES ($1, $2, 'credit', $3)
        `,
        [referrerId, commission, sourceType]
      );

      await client.query(
        `
        UPDATE profile
        SET earned_balance = COALESCE(earned_balance, 0) + $1
        WHERE user_id = $2
        `,
        [commission, referrerId]
      );

      await client.query("COMMIT");

      return {
        message: "Commission added successfully",
        commission,
        referrerId,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}