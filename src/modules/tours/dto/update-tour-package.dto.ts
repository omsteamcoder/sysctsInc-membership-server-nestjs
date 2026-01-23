import { PartialType } from '@nestjs/mapped-types';
import { CreateTourPackageDto } from './create-tour-package.dto';
import { IsArray, IsOptional } from 'class-validator';

export class UpdateTourPackageDto extends PartialType(CreateTourPackageDto) {
  @IsArray()
  @IsOptional()
  destination_ids?: number[];
}