import {
  Controller,
  Post,
  Body,
  Req,
  Param,
  ParseIntPipe,
  UseGuards,
} from "@nestjs/common";
import { WalletService } from "./wallet.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("wallet")
@UseGuards(JwtAuthGuard, RolesGuard)
export class WalletController {
  constructor(private readonly service: WalletService) {}

  @Post("withdraw")
  @Roles("user")
  requestWithdraw(@Req() req, @Body() body: { amount: number }) {
    return this.service.requestWithdraw(req.user.userId, body.amount);
  }

  @Post("earn")
  @Roles("admin")
  addCommission(@Body() body: { userId: number; amount: number }) {
    return this.service.addCommission(body.userId, body.amount);
  }

  @Post("allow")
  @Roles("admin")
  allowWithdraw(@Body() body: { userId: number; amount: number }) {
    return this.service.allowWithdraw(body.userId, body.amount);
  }

  @Post("lock/:userId")
  @Roles("admin")
  lock(@Param("userId", ParseIntPipe) userId: number) {
    return this.service.lockWallet(userId);
  }

  @Post("unlock/:userId")
  @Roles("admin")
  unlock(@Param("userId", ParseIntPipe) userId: number) {
    return this.service.unlockWallet(userId);
  }
}