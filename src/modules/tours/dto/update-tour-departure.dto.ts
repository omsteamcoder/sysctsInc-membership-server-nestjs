import {
  IsNumber,
  IsOptional,
  IsString,
  Min,
  IsBoolean,
} from "class-validator";
import { Type, Transform } from "class-transformer";

export class UpdateTourDepartureDto {
  @Transform(({ value }) => (value ? new Date(value) : undefined))
  @IsOptional()
  departure_date?: Date;

  @Transform(({ value }) => (value ? new Date(value) : undefined))
  @IsOptional()
  end_date?: Date;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  seats_available?: number;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  cut_off_days?: number;

  @IsString()
  @IsOptional()
  special_notes?: string;

  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}
