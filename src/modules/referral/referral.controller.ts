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

  // 🔗 Get referral link (RBA users)
  @Get()
  @Roles("user")
  getReferral(@Req() req) {
    return this.service.getReferralLink(req.user.userId);
  }

  // 💰 Add commission (membership / product / package)
  @Post("commission")
  @Roles("admin")
  addReferralCommission(
    @Body()
    body: {
      referralCode: string;
      amount: number;
      sourceType: "membership" | "product" | "package";
      sourceId?: number;
      fromUserId: number;
    },
  ) {
    return this.service.addReferralCommission({
      referralCode: body.referralCode,
      amount: body.amount,
      sourceType: body.sourceType,
      sourceId: body.sourceId,
      fromUserId: body.fromUserId,
    });
  }
}