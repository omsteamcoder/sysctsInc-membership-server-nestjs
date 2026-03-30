import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength
} from "class-validator";

export class RegisterDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  mobile!: string;

  @IsString()
  @MinLength(6)
  password!: string;

  // Optional metadata
  @IsOptional()
  @IsString()
  registrationSource?: string;

  @IsOptional()
  @IsString()
  deviceId?: string;

  @IsOptional()
@IsString()
referralCode?: string;
}