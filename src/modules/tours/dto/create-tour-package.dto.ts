import { IsString, IsNumber, IsBoolean, IsOptional, IsArray, IsUrl, Min, Max, ArrayMinSize } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTourPackageDto {
  @IsString()
  name!: string;

  @IsString()
  slug!: string;

  @IsNumber()
  @Type(() => Number)
  category_id!: number;

  @IsString()
  @IsOptional()
  short_description?: string;

  @IsString()
  @IsOptional()
  detailed_description?: string;

  @IsNumber()
  @Min(1)
  @Type(() => Number)
  duration_days!: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  duration_nights!: number;

  @IsString()
  @IsOptional()
  difficulty_level?: string;

  @IsNumber()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  min_participants?: number;

  @IsNumber()
  @Type(() => Number)
  @IsOptional()
  max_participants?: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  base_price!: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  @IsOptional()
  discounted_price?: number;

  @IsBoolean()
  @IsOptional()
  is_discount_active?: boolean;

  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  @IsOptional()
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