import { Module } from "@nestjs/common";
import { ToursService } from "./tours.service";
import { ToursController } from "./tours.controller";
import { ToursResolver } from "./tours.resolver";
import { UploadModule } from "modules/upload/upload.module";
import { ImageOptimizationModule } from "modules/image-optimization/image-optimization.module";

@Module({
  imports: [UploadModule, ImageOptimizationModule],
  controllers: [ToursController],
  providers: [ToursService, ToursResolver],
  exports: [ToursService],
})
export class ToursModule {}
