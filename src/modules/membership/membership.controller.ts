import {
  Controller,
  Post,
  Body,
  Req,
  Get,
  UseGuards,
} from "@nestjs/common";

import { MembershipService } from "./membership.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

// ✅ IMPORT DTOs (ONLY THIS)
import { AssignPlanDto } from "./dto/assign-plan.dto";
import { ExtendMembershipDto } from "./dto/extend-membership.dto";
import { PurchasePlanDto } from "./dto/purchase-plan.dto";

@Controller("membership")
@UseGuards(JwtAuthGuard, RolesGuard)
export class MembershipController {
  constructor(private readonly service: MembershipService) {}

  // 🔴 ADMIN: Assign plan
  @Post("assign")
  @Roles("admin")
  async assignPlan(@Body() body: AssignPlanDto) {
    return this.service.assignPlan(
      body.userId,
      body.planType,
      body.planId,
      body.paymentId
    );
  }

  // 🟢 USER: Purchase
  @Post("purchase")
  @Roles("user")
  async purchasePlan(@Req() req, @Body() body: PurchasePlanDto) {
    return this.service.assignPlan(
      req.user.userId,
      body.planType,
      body.planId,
      body.paymentId
    );
  }

  // 🟢 USER: Renew (fixed 12 months)
  @Post("renew")
  @Roles("user")
  async renew(@Req() req) {
    return this.service.renewAnnualPlan(req.user.userId);
  }

  // 🔴 ADMIN: Extend
  @Post("extend")
  @Roles("admin")
  async extend(@Body() body: ExtendMembershipDto) {
    return this.service.extendMembership(body.userId, body.months);
  }

  // 🟢 USER: Status
  @Get("status")
  @Roles("user")
  async getStatus(@Req() req) {
    const active = await this.service.isMembershipActive(
      req.user.userId
    );
    return { active };
  }

  // 🟢 USER: RBA Status
  @Get("rba/status")
  @Roles("user")
  async getRbaStatus(@Req() req) {
    return this.service.getRbaStatus(req.user.userId);
  }
}