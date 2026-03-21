import { Injectable } from "@nestjs/common";
import { ProfileService } from "../profile/profile.service";

@Injectable()
export class WalletService {
  constructor(private readonly profileService: ProfileService) {}

  requestWithdraw(userId: number, amount: number) {
    return this.profileService.requestWithdraw(userId, amount);
  }

  addCommission(userId: number, amount: number) {
    return this.profileService.addCommission(userId, amount);
  }

  allowWithdraw(userId: number, amount: number) {
    return this.profileService.allowWithdraw(userId, amount);
  }

  lockWallet(userId: number) {
    return this.profileService.lockWallet(userId);
  }

  unlockWallet(userId: number) {
    return this.profileService.unlockWallet(userId);
  }
}