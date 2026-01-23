import { InputType, Field, Float,Int } from '@nestjs/graphql';
import { IsString, IsNumber, IsBoolean, IsOptional } from 'class-validator';

@InputType()
export class CreateplanInput {
  @Field()
  @IsString()
  name!: string;

  @Field()
  @IsString()
  type!: string;

  @Field(() => Float)
  @IsNumber()
  price!: number;

  @Field(() => Int)
  @IsNumber()
  validity_months!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

