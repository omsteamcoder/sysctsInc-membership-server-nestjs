import { IsString, IsNumber, IsOptional, IsEnum } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTicketDto {
  user_id!: number;     
  @IsString()
  subject!: string;
  @IsString()
  description!: string;
  @IsString()
  @IsOptional()
  category?: string;
  @IsString()
  @IsOptional()
  priority?: string;
}
