import { InputType, Field, Int, Float } from '@nestjs/graphql';
import { IsString, IsNumber, IsBoolean, IsOptional, IsArray, Min, Max } from 'class-validator';

@InputType()
export class UpdateTourPackageInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  name?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  slug?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  category_id?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  short_description?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  detailed_description?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(1)
  duration_days?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  duration_nights?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  difficulty_level?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(1)
  min_participants?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber()
  max_participants?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  base_price?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  discounted_price?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  is_discount_active?: boolean;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  commission_percentage?: number;

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  includes?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  excludes?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  highlights?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  itinerary?: string[];

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  main_image?: string;

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  gallery?: string[];

  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  destination_ids?: number[];

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  is_featured?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  is_best_seller?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  meta_title?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  meta_description?: string;

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  meta_keywords?: string[];
}