import { IsNumber, IsOptional, IsString, Min, IsBoolean } from 'class-validator';
import { Type, Transform } from 'class-transformer';

export class CreateTourDepartureDto {
  @IsNumber()
  @Type(() => Number)
  tour_package_id!: number;

  @Transform(({ value }) => new Date(value))
  departure_date!: Date;

  @Transform(({ value }) => new Date(value))
  end_date!: Date;

  @IsNumber()
  @Min(1)
  @Type(() => Number)
  seats_available!: number;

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