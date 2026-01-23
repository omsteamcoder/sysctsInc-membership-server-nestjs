import { InputType, Field, Float,Int } from '@nestjs/graphql';
import { IsNumber, IsString, IsOptional, IsEnum } from 'class-validator';

@InputType()
export class CreatePaymentInput {
  @Field(() => Int)
  @IsNumber()
  user_id!: number;

  @Field(() => Int)
  @IsNumber()
  plan_id!: number;

  @Field(() => Float)
  @IsNumber()
  amount!: number;

  @Field()
  @IsString()
  payment_method!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  invoice_link?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsEnum(['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'])
  status?: string;
}

