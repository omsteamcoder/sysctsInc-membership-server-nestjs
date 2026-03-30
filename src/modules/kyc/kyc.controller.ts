import {
  Controller,
  Post,
  Get,
  Patch,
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


  
  @Get("pending")
@Roles("admin")
getPendingKyc() {
  return this.service.getPendingKyc();
}



@Get("approved")
@Roles("admin")
getApprovedKyc() {
  return this.service.getApprovedKyc();
}


@Get("rejected")
@Roles("admin")
getRejectedKyc() {
  return this.service.getRejectedKyc();
}


 

  @Patch("approve/:userId")
approveKyc(
  @Param("userId") userId: number,
  @Req() req
) {
  const adminId = req.user.userId;

  return this.service.approveKyc(userId, adminId);
}

@Patch("reject/:userId")
rejectKyc(
  @Param("userId") userId: number,
  @Body() body: { reason: string },
  @Req() req
) {
  const adminId = req.user.userId; // ✅ from JWT

  return this.service.rejectKyc(userId, adminId, body.reason);
}

@Patch("unlock/:userId")
unlockKyc(
  @Param("userId") userId: number,
  @Req() req
) {
  const adminId = req.user.userId;

  return this.service.unlockKyc(userId, adminId);
}

}