import { IsOptional, IsString, IsNumber, IsDateString, IsBoolean } from 'class-validator';

export class CreateProfileDto {
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() state?: string;
  @IsOptional() @IsString() country?: string;
  @IsOptional() @IsString() pincode?: string;
  @IsOptional() @IsString() membership_type?: string;
  @IsOptional() @IsNumber() plan_id?: number;
  @IsOptional() @IsDateString() plan_validity?: string;
  @IsOptional() @IsString() crypto_wallet?: string;
  @IsOptional() @IsString() crypto_exchange?: string;
  @IsOptional() @IsDateString() dob?: string;
  @IsOptional() @IsString() gender?: string;
  @IsOptional() @IsString() profile_picture?: string;
  @IsOptional() @IsString() marital_status?: string;
  @IsOptional() @IsString() nationality?: string;
  @IsOptional() @IsBoolean() wallet_locked?: boolean;
  @IsOptional() @IsBoolean() exchange_locked?: boolean;
}