import { Injectable, BadRequestException } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";

@Injectable()
export class WalletService {
  constructor(private readonly db: PostgresService) {}

  // 🟢 Add commission (admin)
  async addCommission(userId: number, amount: number) {
    const commission = amount * 0.1; // 10%

    await this.db.query("BEGIN");

    try {
      // 1️⃣ Add transaction
      await this.db.query(
        `INSERT INTO wallet_transactions (user_id, amount, type, source)
         VALUES ($1, $2, 'credit', 'referral')`,
        [userId, commission],
      );

      // 2️⃣ Update balance
      await this.db.query(
        `UPDATE profile 
         SET earned_balance = COALESCE(earned_balance, 0) + $1
         WHERE user_id = $2`,
        [commission, userId],
      );

      await this.db.query("COMMIT");

      return { message: "Commission added", commission };
    } catch (e) {
      await this.db.query("ROLLBACK");
      throw e;
    }
  }

  // 🟢 Request withdraw (user)
  async requestWithdraw(userId: number, amount: number) {
    const res = await this.db.query(
      `SELECT withdrawable_balance, wallet_locked, plan_validity 
       FROM profile WHERE user_id = $1`,
      [userId],
    );

    const user = res.rows[0];

    if (!user) throw new BadRequestException("User not found");

    if (user.wallet_locked) {
      throw new BadRequestException("Wallet is locked");
    }

    // Membership must be active
    if (!user.plan_validity || new Date(user.plan_validity) < new Date()) {
      throw new BadRequestException("Membership expired");
    }

    if ((user.withdrawable_balance || 0) < amount) {
      throw new BadRequestException("Insufficient balance");
    }

    await this.db.query(
      `INSERT INTO withdraw_requests (user_id, amount)
       VALUES ($1, $2)`,
      [userId, amount],
    );

    return { message: "Withdraw request submitted" };
  }

  // 🟢 Admin approve withdraw
  async approveWithdraw(requestId: number, adminId: number) {
    await this.db.query("BEGIN");

    try {
      const res = await this.db.query(
        `SELECT * FROM withdraw_requests WHERE id = $1`,
        [requestId],
      );

      const req = res.rows[0];

      if (!req || req.status !== "pending") {
        throw new BadRequestException("Invalid request");
      }

      // Update request
      await this.db.query(
        `UPDATE withdraw_requests 
         SET status = 'approved',
             processed_at = NOW(),
             processed_by = $2
         WHERE id = $1`,
        [requestId, adminId],
      );

      // Deduct balance
      await this.db.query(
        `UPDATE profile 
         SET withdrawable_balance = withdrawable_balance - $1
         WHERE user_id = $2`,
        [req.amount, req.user_id],
      );

      // Add transaction
      await this.db.query(
        `INSERT INTO wallet_transactions (user_id, amount, type, source)
         VALUES ($1, $2, 'debit', 'withdrawal')`,
        [req.user_id, req.amount],
      );

      await this.db.query("COMMIT");

      return { message: "Withdraw approved" };
    } catch (e) {
      await this.db.query("ROLLBACK");
      throw e;
    }
  }

  // 🟢 Lock wallet
  async lockWallet(userId: number) {
    await this.db.query(
      `UPDATE profile SET wallet_locked = true WHERE user_id = $1`,
      [userId],
    );

    return { message: "Wallet locked" };
  }


  async allowWithdraw(userId: number, amount: number) {
  await this.db.query(
    `UPDATE profile 
     SET withdrawable_balance = COALESCE(withdrawable_balance, 0) + $1
     WHERE user_id = $2`,
    [amount, userId],
  );

  return { message: "Withdraw allowed amount added" };
}



  // 🟢 Unlock wallet
  async unlockWallet(userId: number) {
    await this.db.query(
      `UPDATE profile SET wallet_locked = false WHERE user_id = $1`,
      [userId],
    );

    return { message: "Wallet unlocked" };
  }
}