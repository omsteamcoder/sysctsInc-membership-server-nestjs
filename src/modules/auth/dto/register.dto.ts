import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MinLength } from "class-validator";

export class RegisterDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  mobile!: string;
  
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, {
    message: "Invalid PAN format (e.g. ABCDE1234F)",
  })
  panNumber!: string;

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
}
