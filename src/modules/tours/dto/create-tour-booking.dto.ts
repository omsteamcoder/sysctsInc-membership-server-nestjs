// create-tour-booking.dto.ts
import { IsString, IsNumber, IsArray, IsOptional, Min, Max, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class ParticipantDto {
  @IsString()
  full_name!: string;

  @IsNumber()
  @Min(1)
  @Max(120)
  age!: number;

  @IsString()
  @IsOptional()
  gender?: string;

  @IsString()
  @IsOptional()
  id_proof_type?: string;

  @IsString()
  @IsOptional()
  id_proof_number?: string;

  @IsString()
  @IsOptional()
  emergency_contact?: string;

  @IsString()
  @IsOptional()
  medical_conditions?: string;

  @IsString()
  @IsOptional()
  dietary_preferences?: string;

  @IsString()
  @IsOptional()
  room_sharing_preference?: string;
}

export class CreateTourBookingDto {
  @IsNumber()
  @Type(() => Number)
  tour_package_id!: number;

  @IsNumber()
  @Type(() => Number)
  departure_id!: number;

  @IsNumber()
  @Min(1)
  @Type(() => Number)
  total_participants!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ParticipantDto)
  participants_details!: ParticipantDto[];

  @IsString()
  @IsOptional()
  special_requirements?: string;

  @IsString()
  @IsOptional()
  payment_method?: string;

  // This will be set from JWT token, not from request body
  @IsOptional()
  user_id?: number;
}

// Interface for service method
export interface CreateBookingData {
  user_id: number;
  tour_package_id: number;
  departure_id: number;
  total_participants: number;
  participants_details: any[];
  special_requirements?: string;
  payment_method?: string;
}