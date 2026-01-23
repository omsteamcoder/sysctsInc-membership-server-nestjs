// create-tour-booking.input.ts
import { InputType, Field, Int } from '@nestjs/graphql';
import { IsString, IsNumber, IsArray, IsOptional, Min, Max, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

@InputType()
class ParticipantInput {
  @Field()
  @IsString()
  full_name!: string;

  @Field(() => Int)
  @IsNumber()
  @Min(1)
  @Max(120)
  age!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  gender?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  id_proof_type?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  id_proof_number?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  emergency_contact?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  medical_conditions?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  dietary_preferences?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  room_sharing_preference?: string;
}

@InputType()
export class CreateTourBookingInput {
  @Field(() => Int)
  @IsNumber()
  tour_package_id!: number;

  @Field(() => Int)
  @IsNumber()
  departure_id!: number;

  @Field(() => Int)
  @IsNumber()
  @Min(1)
  total_participants!: number;

  @Field(() => [ParticipantInput])
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ParticipantInput)
  participants_details!: ParticipantInput[];

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  special_requirements?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  payment_method?: string;

  // This is NOT a field in the GraphQL input
  // It will be set from context
  user_id?: number;
}