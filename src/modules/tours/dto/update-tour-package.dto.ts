import { IsString, IsNumber, IsBoolean, IsOptional, IsArray, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateTourPackageDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  category_id?: number;

  @IsString()
  @IsOptional()
  short_description?: string;

  @IsString()
  @IsOptional()
  detailed_description?: string;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  duration_days?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  duration_nights?: number;

  @IsString()
  @IsOptional()
  difficulty_level?: string;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  min_participants?: number;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  max_participants?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  base_price?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  discounted_price?: number;

  @IsBoolean()
  @IsOptional()
  is_discount_active?: boolean;

  @IsNumber()
  @IsOptional()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  commission_percentage?: number;

  @IsArray()
  @IsOptional()
  includes?: string[];

  @IsArray()
  @IsOptional()
  excludes?: string[];

  @IsArray()
  @IsOptional()
  highlights?: string[];

  @IsArray()
  @IsOptional()
  itinerary?: any[];

  @IsString()
  @IsOptional()
  main_image?: string;

  @IsArray()
  @IsOptional()
  gallery?: any[];

  @IsArray()
  @IsOptional()
  destination_ids?: number[];

  @IsBoolean()
  @IsOptional()
  is_active?: boolean;

  @IsBoolean()
  @IsOptional()
  is_featured?: boolean;

  @IsBoolean()
  @IsOptional()
  is_best_seller?: boolean;

  @IsString()
  @IsOptional()
  meta_title?: string;

  @IsString()
  @IsOptional()
  meta_description?: string;

  @IsArray()
  @IsOptional()
  meta_keywords?: string[];
}