import { Module } from "@nestjs/common";
import { plansService } from "./plan.service";
import { plansController } from "./plan.controller";
import { plansResolver } from "./plan.resolver";

@Module({
  controllers: [plansController],
  providers: [plansService, plansResolver],
  exports: [plansService],
})
export class plansModule {}
