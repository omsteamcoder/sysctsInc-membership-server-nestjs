import { Module } from "@nestjs/common";
import { ReferralController } from "./referral.controller";
import { ReferralService } from "./referral.service";
import { ProfileService } from "../profile/profile.service";

@Module({
  controllers: [ReferralController],
  providers: [ReferralService, ProfileService],
})
export class ReferralModule {}