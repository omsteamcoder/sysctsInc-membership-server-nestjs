import { IsString, IsOptional, IsNumber, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';

export class SearchToursDto {
  @IsString()
  @IsOptional()
  search?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  category_id?: number;

  @IsString()
  @IsOptional()
  category_slug?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  destination_id?: number;

  @IsString()
  @IsOptional()
  destination_slug?: string;

  @IsBoolean()
  @IsOptional()
  @Type(() => Boolean)
  is_active?: boolean;

  @IsBoolean()
  @IsOptional()
  @Type(() => Boolean)
  is_featured?: boolean;

  @IsBoolean()
  @IsOptional()
  @Type(() => Boolean)
  is_best_seller?: boolean;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  min_price?: number;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  max_price?: number;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  duration_min?: number;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  duration_max?: number;

  @IsString()
  @IsOptional()
  sort_by?: string;

  @IsString()
  @IsOptional()
  sort_order?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  offset?: number;

  @IsBoolean()
  @IsOptional()
  @Type(() => Boolean)
  noCache?: boolean;
}