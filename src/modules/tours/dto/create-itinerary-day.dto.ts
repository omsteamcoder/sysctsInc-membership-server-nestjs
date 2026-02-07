import { IsString, IsNumber, IsOptional, IsArray, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateItineraryDayDto {
  @IsNumber()
  @Type(() => Number)
  tour_package_id!: number;

  @IsNumber()
  @Min(1)
  @Type(() => Number)
  day_number!: number;

  @IsString()
  title!: string;

  @IsString()
  description!: string;

  @IsString()
  @IsOptional()
  accommodation_type?: string;

  @IsString()
  @IsOptional()
  meal_plan?: string;

  @IsArray()
  @IsOptional()
  activities?: string[];

  @IsString()
  @IsOptional()
  distance_covered?: string;

  @IsArray()
  @IsOptional()
  images?: any[];

  @IsNumber()
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  display_order?: number;
}