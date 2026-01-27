import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bull";
import { EmailService } from "./email.service";
import { EmailProcessor } from "./email.processor";

@Module({
  imports: [
    BullModule.registerQueue({
      name: "emailQueue-sys",
    }),
  ],
  providers: [EmailService, EmailProcessor],
  exports: [EmailService],
})
export class EmailModule {}
