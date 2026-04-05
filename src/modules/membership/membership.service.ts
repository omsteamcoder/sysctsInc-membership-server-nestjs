import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";

@Injectable()
export class MembershipService {
  constructor(private readonly db: PostgresService) {}

  // ✅ ASSIGN PLAN
  async assignPlan(
    userId: number,
    planType: string,
    planId: number,
    paymentId?: string
  ) {
    const client = await this.db.getClient();

    try {
      await client.query("BEGIN");

      // 1️⃣ Validate profile & KYC
      const profileRes = await client.query(
        `SELECT kyc_status, plan_validity FROM profile WHERE user_id = $1`,
        [userId]
      );

      if (!profileRes.rows.length) {
        throw new NotFoundException("Profile not found");
      }

      if (profileRes.rows[0].kyc_status !== "verified") {
        throw new BadRequestException(
          "Complete KYC verification before purchasing membership"
        );
      }

      // 🔒 VALIDATE PLAN
      if (planType === "membership" && planId !== 1) {
        throw new BadRequestException("Invalid membership plan");
      }

      if (planType === "rba" && planId !== 2) {
        throw new BadRequestException("Invalid RBA plan");
      }

      if (!["membership", "rba"].includes(planType)) {
        throw new BadRequestException("Invalid plan type");
      }

      // 🔴 RBA requires ACTIVE membership
      if (planType === "rba") {
        const validity = profileRes.rows[0]?.plan_validity;

        if (!validity || new Date(validity) <= new Date()) {
          throw new BadRequestException(
            "Active membership required to purchase RBA"
          );
        }

        const userCheck = await client.query(
          `SELECT is_rba_member FROM users WHERE id = $1`,
          [userId]
        );

        if (userCheck.rows[0]?.is_rba_member) {
          throw new BadRequestException("Already an RBA member");
        }

        // ✅ ONLY update users table
        await client.query(
          `UPDATE users SET is_rba_member = true WHERE id = $1`,
          [userId]
        );

        // referral code
        const existing = await client.query(
          `SELECT referral_code FROM users WHERE id = $1`,
          [userId]
        );

        if (!existing.rows[0]?.referral_code) {
          const seq = await client.query(
            `SELECT nextval('referral_seq') as num`
          );

          const code = `RBA${seq.rows[0].num}`;

          await client.query(
            `UPDATE users SET referral_code = $1 WHERE id = $2`,
            [code, userId]
          );
        }

        // ✅ HISTORY ONLY (no profile update)
        await client.query(
          `
          INSERT INTO membership_history
          (user_id, plan_id, type, payment_id, start_date, end_date)
          VALUES ($1, $2, $3, $4, NOW(), NULL)
          `,
          [userId, planId, planType, paymentId || null]
        );

        await client.query("COMMIT");

        return { message: "RBA activated successfully" };
      }

      // 🟢 MEMBERSHIP FLOW

      const validityQuery = `NOW() + INTERVAL '12 months'`;

      await client.query(
        `
        UPDATE profile
        SET membership_type = 'membership',
            plan_id = $1,
            plan_validity = ${validityQuery}
        WHERE user_id = $2
        `,
        [planId, userId]
      );

      await client.query(
        `
        INSERT INTO membership_history
        (user_id, plan_id, type, payment_id, start_date, end_date)
        VALUES ($1, $2, $3, $4, NOW(), ${validityQuery})
        `,
        [userId, planId, planType, paymentId || null]
      );

      await client.query("COMMIT");

      return { message: "Membership activated successfully" };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  // ✅ USER RENEW
  async renewAnnualPlan(userId: number) {
    const profile = await this.db.query(
      `SELECT plan_validity FROM profile WHERE user_id = $1`,
      [userId]
    );

    if (!profile.rows.length) {
      throw new NotFoundException("Profile not found");
    }

    await this.db.query(
      `
      UPDATE profile 
      SET plan_validity =
        CASE
          WHEN plan_validity IS NULL OR plan_validity < NOW()
            THEN NOW() + INTERVAL '1 year'
          ELSE plan_validity + INTERVAL '1 year'
        END
      WHERE user_id = $1
      `,
      [userId]
    );

    return { message: "Membership renewed successfully" };
  }

  // ✅ ADMIN EXTEND
  async extendMembership(userId: number, months: number) {
    if (!months || months <= 0) {
      throw new BadRequestException("Invalid months");
    }

    const profile = await this.db.query(
      `SELECT plan_validity FROM profile WHERE user_id = $1`,
      [userId]
    );

    if (!profile.rows.length) {
      throw new NotFoundException("Profile not found");
    }

    await this.db.query(
      `
      UPDATE profile 
      SET plan_validity =
        CASE
          WHEN plan_validity IS NULL OR plan_validity < NOW()
            THEN NOW() + ($2 || ' months')::INTERVAL
          ELSE plan_validity + ($2 || ' months')::INTERVAL
        END
      WHERE user_id = $1
      `,
      [userId, months]
    );

    return { message: `Extended by ${months} months` };
  }

  // ✅ RBA STATUS
  async getRbaStatus(userId: number) {
    const res = await this.db.query(
      `SELECT is_rba_member, referral_code FROM users WHERE id = $1`,
      [userId]
    );

    return {
      isRba: res.rows[0]?.is_rba_member || false,
      referralCode: res.rows[0]?.referral_code || null,
    };
  }

  // ✅ MEMBERSHIP ACTIVE CHECK (FINAL FIX)
  async isMembershipActive(userId: number): Promise<boolean> {
    const res = await this.db.query(
      `SELECT plan_validity FROM profile WHERE user_id = $1`,
      [userId]
    );

    const row = res.rows[0];

    if (!row || !row.plan_validity) return false;

    return new Date(row.plan_validity) > new Date();
  }
}