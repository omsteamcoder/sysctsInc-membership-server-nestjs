import { IsEmail, IsString, IsOptional, IsBoolean, IsNumber } from 'class-validator';

export class CreateUserDto {
  @IsString()
  name?: string;

  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  mobile?: string;

  @IsString()
  password?: string;

  @IsOptional()
  @IsNumber()
  role_id?: number;

  @IsOptional()
  @IsBoolean()
  legacy_user_flag?: boolean;

  @IsOptional()
  @IsString()
  registration_source?: string;

  @IsOptional()
  @IsString()
  referral_code?: string;
}