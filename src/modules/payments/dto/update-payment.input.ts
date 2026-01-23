import { InputType, Field, Float ,Int} from '@nestjs/graphql';
import { IsNumber, IsString, IsOptional, IsEnum } from 'class-validator';

@InputType()
export class UpdatePaymentInput {
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  user_id?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  plan_id?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  amount?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  payment_method?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsEnum(['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'])
  status?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  invoice_link?: string;
}

