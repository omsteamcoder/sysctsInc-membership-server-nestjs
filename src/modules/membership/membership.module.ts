import { Module } from "@nestjs/common";
import { MembershipController } from "./membership.controller";
import { MembershipService } from "./membership.service";
import { ProfileService } from "../profile/profile.service";

@Module({
  controllers: [MembershipController],
  providers: [MembershipService, ProfileService],
})
export class MembershipModule {}