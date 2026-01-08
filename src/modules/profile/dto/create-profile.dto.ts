import { IsOptional, IsString, IsNumber, IsDateString } from 'class-validator';

export class CreateProfileDto {
  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  pincode?: string;

  @IsOptional()
  @IsString()
  membership_type?: string;

  @IsOptional()
  @IsNumber()
  package_id?: number;

  @IsOptional()
  @IsDateString()
  package_validity?: string;

  @IsOptional()
  @IsString()
  crypto_wallet?: string;

  @IsOptional()
  @IsString()
  crypto_exchange?: string;
}