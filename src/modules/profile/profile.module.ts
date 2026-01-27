// src/modules/profile/profile.module.ts
import { Module } from "@nestjs/common";
import { ProfileService } from "./profile.service";
import { ProfileController } from "./profile.controller";
import { ProfileResolver } from "./profile.resolver";
import { ImageOptimizationModule } from "modules/image-optimization/image-optimization.module";

@Module({
  imports: [ImageOptimizationModule],
  controllers: [ProfileController],
  providers: [ProfileService, ProfileResolver],
  exports: [ProfileService],
})
export class ProfileModule {}
