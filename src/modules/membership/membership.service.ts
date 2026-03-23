import { Injectable, BadRequestException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";

@Injectable()
export class MembershipService {
  constructor(private readonly db: PostgresService) {}

  async assignPlan(userId: number, planType: string, planId: number) {
    let validityQuery = "NULL";

    if (planType === "membership") {
      validityQuery = "NOW() + INTERVAL '1 year'";
    }

    await this.db.query(
      `UPDATE profile 
       SET membership_type = $2,
           plan_id = $3,
           plan_validity = ${validityQuery}
       WHERE user_id = $1`,
      [userId, planType, planId],
    );

    return { message: "Plan assigned successfully" };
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