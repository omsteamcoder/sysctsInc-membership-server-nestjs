// src/modules/image-optimization/image-optimization.module.ts
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ImageOptimizationProcessor } from './image-optimization.processor';
import { ImageOptimizationService } from './image-optimization.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'image-optimization-sys',
    }),
  ],
  providers: [ImageOptimizationProcessor, ImageOptimizationService],
  exports: [ImageOptimizationService],
})
export class ImageOptimizationModule {}