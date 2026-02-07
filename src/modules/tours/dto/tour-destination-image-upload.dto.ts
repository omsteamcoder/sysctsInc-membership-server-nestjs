// tour-destination-image-upload.dto.ts
import { IsNotEmpty, IsOptional } from 'class-validator';

// This DTO is used when uploading with file
export class TourDestinationImageUploadDto {
  @IsNotEmpty()
  name!: string;

  @IsNotEmpty()
  slug!: string;

  @IsOptional()
  state?: string;

  @IsOptional()
  description?: string;

  @IsOptional()
  highlights?: string;

  @IsOptional()
  best_time_to_visit?: string;

  @IsOptional()
  gallery?: any[];

  @IsOptional()
  is_popular?: boolean;

  @IsOptional()
  is_active?: boolean;

  @IsOptional()
  display_order?: number;

  @IsOptional()
  meta_title?: string;

  @IsOptional()
  meta_description?: string;
}