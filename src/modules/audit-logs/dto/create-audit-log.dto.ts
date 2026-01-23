import { IsNumber, IsString, IsOptional, IsObject } from "class-validator";
import { Type } from "class-transformer";

export class CreateAuditLogDto {
  @IsNumber()
  @Type(() => Number)
  admin_id?: number;

  @IsString()
  action?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  target_user_id?: number;

  @IsObject()
  @IsOptional()
  details?: any;

  ip_address?: string;
  user_agent?: string;
}
