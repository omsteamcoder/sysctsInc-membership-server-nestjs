import { Module } from '@nestjs/common';
import { ToursService } from './tours.service';
import { ToursController } from './tours.controller';
import { ToursResolver } from './tours.resolver';

@Module({
  controllers: [ToursController],
  providers: [ToursService, ToursResolver],
  exports: [ToursService],
})
export class ToursModule {}