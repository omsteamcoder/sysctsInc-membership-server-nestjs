import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bull";
import { TypeOrmModule } from "@nestjs/typeorm"; // ✅ ADD
import { EmailService } from "./email.service";
import { EmailProcessor } from "./email.processor";
import { EmailLog } from "./entities/email-log.entity"; // ✅ ADD

@Module({
  imports: [
    BullModule.registerQueue({
      name: "emailQueue-sys",
    }),
    TypeOrmModule.forFeature([EmailLog]) // ✅ REQUIRED
  ],
  providers: [EmailService, EmailProcessor],
  exports: [EmailService],
})
export class EmailModule {}