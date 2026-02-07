// update-tour-destination.dto.ts
import {
  IsString,
  IsOptional,
  IsBoolean,
  IsArray,
  IsNumber,
  Min,
  IsUrl,
} from "class-validator";
import { Type } from "class-transformer";

export class UpdateTourDestinationDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  state?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  highlights?: string;

  @IsString()
  @IsOptional()
  best_time_to_visit?: string;


  @IsArray()
  @IsOptional()
  @Type(() => String)
  gallery?: string[];

  @IsBoolean()
  @IsOptional()
  @Type(() => Boolean)
  is_popular?: boolean;

  @IsBoolean()
  @IsOptional()
  @Type(() => Boolean)
  is_active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @Min(0)
  display_order?: number;

  @IsString()
  @IsOptional()
  meta_title?: string;

  @IsString()
  @IsOptional()
  meta_description?: string;
}
