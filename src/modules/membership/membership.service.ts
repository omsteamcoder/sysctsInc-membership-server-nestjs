import { Injectable } from "@nestjs/common";
import { ProfileService } from "../profile/profile.service";

@Injectable()
export class MembershipService {
  constructor(private readonly profileService: ProfileService) {}

  assignPlan(userId: number, planType: string, planId: number) {
    return this.profileService.assignPlan(userId, planType, planId);
  }

  renewAnnualPlan(userId: number) {
    return this.profileService.renewAnnualPlan(userId);
  }

  extendMembership(userId: number, months: number) {
    return this.profileService.extendMembership(userId, months);
  }
}