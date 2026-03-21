import { Module } from "@nestjs/common";
import { KycController } from "./kyc.controller";
import { KycService } from "./kyc.service";
import { ProfileService } from "../profile/profile.service";

@Module({
  controllers: [KycController],
  providers: [KycService, ProfileService],
})
export class KycModule {}