// create-tour-destination.dto.ts
import {
  IsString,
  IsOptional,
  IsBoolean,
  IsArray,
  IsNotEmpty,
  Min,
  IsUrl,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateTourDestinationDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  slug!: string;

  @IsString()
  @IsOptional()
  state?: string = "Tamil Nadu";

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  highlights?: string;

  @IsString()
  @IsOptional()
  best_time_to_visit?: string;

  @IsString()
  @IsOptional()
  @IsUrl({ require_tld: false }) // Allow relative URLs
  image_url?: string;

  @IsArray()
  @IsOptional()
  gallery?: any[];

  @IsBoolean()
  @IsOptional()
  is_popular?: boolean = false;

  @IsBoolean()
  @IsOptional()
  is_active?: boolean = true;

  @IsOptional()
  @Type(() => Number)
  @Min(0)
  display_order?: number = 0;

  @IsString()
  @IsOptional()
  meta_title?: string;

  @IsString()
  @IsOptional()
  meta_description?: string;
}
