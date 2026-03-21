import { Module } from "@nestjs/common";
import { WalletController } from "./wallet.controller";
import { WalletService } from "./wallet.service";
import { ProfileService } from "../profile/profile.service";

@Module({
  controllers: [WalletController],
  providers: [WalletService, ProfileService],
})
export class WalletModule {}