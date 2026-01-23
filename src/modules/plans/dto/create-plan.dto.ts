import { IsString, IsNumber, IsBoolean, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateplanDto {
  @IsString()
  name!: string;

  @IsString()
  type!: string;

  @IsNumber()
  @Type(() => Number)
  price!: number;

  @IsNumber()
  @Type(() => Number)
  validity_months!: number;

  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}