import { IsString, IsNumber, IsOptional, IsArray, Min } from "class-validator";
import { Type } from "class-transformer";

export class UpdateItineraryDayDto {
  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  day_number?: number;

  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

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
  images?: { url: string }[];

  @IsArray()
  @IsOptional()
  removedImages?: string[];

  @IsNumber()
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  display_order?: number;
}
