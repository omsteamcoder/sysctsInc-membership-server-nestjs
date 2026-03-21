import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ReferralService } from "./referral.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("referral")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReferralController {
  constructor(private readonly service: ReferralService) {}

  // Get referral link
  @Get()
  @Roles("user")
  getReferral(@Req() req) {
    return this.service.getReferralLink(req.user.userId);
  }

  // Admin triggers commission (on sale)
  @Post("commission")
  @Roles("admin")
  addReferralCommission(
    @Body() body: { referralCode: string; amount: number },
  ) {
    return this.service.addReferralCommission(
      body.referralCode,
      body.amount,
    );
  }
}