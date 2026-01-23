import { IsNumber, IsString, IsOptional, IsEnum } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePaymentDto {
  @IsNumber()
  @Type(() => Number)
  user_id!: number;

  @IsNumber()
  @Type(() => Number)
  plan_id!: number;

  @IsNumber()
  @Type(() => Number)
  amount!: number;

  @IsString()
  payment_method!: string;

  @IsString()
  @IsOptional()
  invoice_link?: string;

  @IsString()
  @IsOptional()
  @IsEnum(['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'])
  status?: string;
}