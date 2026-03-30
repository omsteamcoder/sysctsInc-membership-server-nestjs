import { Injectable, BadRequestException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";


@Injectable()
export class MembershipService {
  constructor(private readonly db: PostgresService) {}


  async assignPlan(userId: number, planType: string, planId: number) {
  // 1️⃣ Check KYC status (IMPORTANT 🔥)
  const profile = await this.db.query(
    `SELECT kyc_status FROM profile WHERE user_id = $1`,
    [userId]
  );

  const kycStatus = profile.rows[0]?.kyc_status;

  if (kycStatus !== "verified") {
    throw new BadRequestException(
      "Complete KYC verification before purchasing membership"
    );
  }

  // 2️⃣ Decide validity
  let validityQuery = "NULL";

  if (planType === "membership") {
    validityQuery = "NOW() + INTERVAL '12 months'";
  }

  // RBA = lifetime (no expiry)
  if (planType === "rba") {
    validityQuery = "NOW() + INTERVAL '100 years'";
  }




if (planType === "rba") {
  // 1️⃣ Mark as RBA
  await this.db.query(
    `UPDATE users SET is_rba_member = true WHERE id = $1`,
    [userId]
  );

  // 2️⃣ Check if already has code
  const existing = await this.db.query(
    `SELECT referral_code FROM users WHERE id = $1`,
    [userId]
  );

  if (!existing.rows[0]?.referral_code) {
    // 3️⃣ Get next sequence
    const seq = await this.db.query(
      `SELECT nextval('referral_seq') as num`
    );

    const number = seq.rows[0].num;

    const code = `RBA${number}`;

    // 4️⃣ Save code
    await this.db.query(
      `UPDATE users SET referral_code = $1 WHERE id = $2`,
      [code, userId]
    );
  }
}





  // 3️⃣ Update profile
  await this.db.query(
    `
    UPDATE profile
    SET membership_type = $1,
        plan_id = $2,
        plan_validity = ${validityQuery}
    WHERE user_id = $3
    `,
    [planType, planId, userId]
  );

  // 4️⃣ If RBA → update users table
  if (planType === "rba") {
    await this.db.query(
      `UPDATE users SET is_rba_member = true WHERE id = $1`,
      [userId]
    );
  }

  return {
    message: `${planType.toUpperCase()} activated successfully`,
  };
}


  async renewAnnualPlan(userId: number) {
    await this.db.query(
      `UPDATE profile 
       SET plan_validity = NOW() + INTERVAL '1 year'
       WHERE user_id = $1`,
      [userId],
    );

    return { message: "Membership renewed" };
  }

  async extendMembership(userId: number, months: number) {
    if (!months || months <= 0) {
      throw new BadRequestException("Invalid months");
    }

    await this.db.query(
      `UPDATE profile 
       SET plan_validity = 
         CASE 
           WHEN plan_validity IS NULL THEN NOW() + ($2 || ' months')::INTERVAL
           ELSE plan_validity + ($2 || ' months')::INTERVAL
         END
       WHERE user_id = $1`,
      [userId, months],
    );

    return { message: `Extended by ${months} months` };
  }
}