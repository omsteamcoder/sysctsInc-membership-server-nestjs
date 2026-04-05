import { IsNumber, IsString, IsOptional, IsIn } from "class-validator";

export class AssignPlanDto {
  @IsNumber()
  userId!: number;

  @IsString()
  @IsIn(["membership", "rba"])
  planType!: string;

  @IsNumber()
  @IsIn([1, 2])
  planId!: number;

  @IsOptional()
  @IsString()
  paymentId?: string;
}