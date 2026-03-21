import {
  Controller,
  Post,
  Req,
  Param,
  Body,
  ParseIntPipe,
  UseGuards,
} from "@nestjs/common";
import { KycService } from "./kyc.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("kyc")
@UseGuards(JwtAuthGuard, RolesGuard)
export class KycController {
  constructor(private readonly service: KycService) {}

  @Post("submit")
  @Roles("user")
  submitKyc(@Req() req) {
    return this.service.submitKyc(req.user.userId);
  }

  @Post("approve/:userId")
  @Roles("admin")
  approveKyc(
    @Param("userId", ParseIntPipe) userId: number,
    @Req() req,
  ) {
    return this.service.approveKyc(userId, req.user.userId);
  }

  @Post("reject/:userId")
  @Roles("admin")
  rejectKyc(
    @Param("userId", ParseIntPipe) userId: number,
    @Body() body: { reason: string },
  ) {
    return this.service.rejectKyc(userId, body.reason);
  }

  @Post("unlock/:userId")
  @Roles("admin")
  unlockKyc(@Param("userId", ParseIntPipe) userId: number) {
    return this.service.unlockKyc(userId);
  }
}