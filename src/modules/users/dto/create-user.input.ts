import { InputType, Field } from "@nestjs/graphql";
import {
  IsEmail,
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
} from "class-validator";

@InputType()
export class CreateUserInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  name?: string;

  @Field()
  @IsEmail()
  email?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  mobile?: string;

  @Field()
  @IsString()
  password?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsNumber()
  role_id?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  legacy_user_flag?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  registration_source?: string;

  @Field({ nullable: true })
  referral_code?: string;
}
