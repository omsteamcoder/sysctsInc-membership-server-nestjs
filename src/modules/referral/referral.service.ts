import { Injectable } from "@nestjs/common";
import { ProfileService } from "../profile/profile.service";

@Injectable()
export class ReferralService {
  constructor(private readonly profileService: ProfileService) {}

  getReferralLink(userId: number) {
    return this.profileService.getReferralLink(userId);
  }

  addReferralCommission(referralCode: string, amount: number) {
    return this.profileService.addReferralCommission(
      referralCode,
      amount,
    );
  }
}