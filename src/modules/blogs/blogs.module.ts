import { Module } from '@nestjs/common';
import { BlogsService } from './blogs.service';
import { BlogsResolver } from './blogs.resolver';
import { BlogsController } from './blogs.controller';
import { ImageOptimizationModule } from 'modules/image-optimization/image-optimization.module';

@Module({
  imports:[ImageOptimizationModule],
  controllers: [BlogsController],
  providers: [BlogsService, BlogsResolver],
  exports: [BlogsService]
})
export class BlogsModule {}
