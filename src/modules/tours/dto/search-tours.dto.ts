import { IsString, IsNumber, IsBoolean, IsOptional, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class SearchToursDto {
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;

  @IsNumber()
  @Type(() => Number)
  @IsOptional()
  category_id?: number;

  @IsString()
  @IsOptional()
  category_slug?: string;

  @IsNumber()
  @Type(() => Number)
  @IsOptional()
  destination_id?: number;

  @IsString()
  @IsOptional()
  destination_slug?: string;

  @IsBoolean()
  @IsOptional()
  is_featured?: boolean;

  @IsBoolean()
  @IsOptional()
  is_best_seller?: boolean;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  @IsOptional()
  min_price?: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  @IsOptional()
  max_price?: number;

  @IsNumber()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  duration_min?: number;

  @IsNumber()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  duration_max?: number;

  @IsString()
  @IsOptional()
  search?: string;

  @IsNumber()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  limit?: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  @IsOptional()
  offset?: number;

  @IsBoolean()
  @IsOptional()
  noCache?: boolean;
}