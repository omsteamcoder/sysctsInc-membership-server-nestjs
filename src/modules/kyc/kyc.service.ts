import { Injectable } from "@nestjs/common";
import { ProfileService } from "../profile/profile.service";

@Injectable()
export class KycService {
  constructor(private readonly profileService: ProfileService) {}

  submitKyc(userId: number) {
    return this.profileService.submitKyc(userId);
  }

  approveKyc(userId: number, adminId: number) {
    return this.profileService.approveKyc(userId, adminId);
  }

  rejectKyc(userId: number, reason: string) {
    return this.profileService.rejectKyc(userId, reason);
  }

  unlockKyc(userId: number) {
    return this.profileService.unlockKyc(userId);
  }
}