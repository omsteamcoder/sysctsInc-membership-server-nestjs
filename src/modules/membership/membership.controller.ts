import {
  Controller,
  Post,
  Body,
  Req,
  Param,
  ParseIntPipe,
  UseGuards,
} from "@nestjs/common";
import { MembershipService } from "./membership.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("membership")
@UseGuards(JwtAuthGuard, RolesGuard)
export class MembershipController {
  constructor(private readonly service: MembershipService) {}

  // Admin assign plan
  @Post("assign")
  @Roles("admin")
  assignPlan(@Body() body: { userId: number; planType: string; planId: number }) {
      console.log("🔥 MEMBERSHIP CONTROLLER HIT");

    return this.service.assignPlan(body.userId, body.planType, body.planId);
  }

  // User renew
  @Post("renew")
  @Roles("user")
  renew(@Req() req) {
    return this.service.renewAnnualPlan(req.user.userId);
  }

  // Admin extend
  @Post("extend")
  @Roles("admin")
  extend(@Body() body: { userId: number; months: number }) {
    return this.service.extendMembership(body.userId, body.months);
  }
}