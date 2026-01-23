import { InputType, Field, Int, Float } from '@nestjs/graphql';
import { IsString, IsNumber, IsBoolean, IsOptional, Min, Max } from 'class-validator';

@InputType()
export class SearchToursInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  category_id?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  category_slug?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  destination_id?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  destination_slug?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  is_featured?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  is_best_seller?: boolean;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  min_price?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  max_price?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(1)
  duration_min?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(1)
  duration_max?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  search?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(1)
  limit?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  offset?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  noCache?: boolean;
}