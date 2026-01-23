import { InputType, Field ,Int} from '@nestjs/graphql';
import { IsString, IsNumber, IsOptional, IsEnum } from 'class-validator';

@InputType()
export class CreateTicketInput {
  @Field(() => Int)
  @IsNumber()
  user_id!: number;

  @Field()
  @IsString()
  subject!: string;

  @Field()
  @IsString()
  description!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  category?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsEnum(['LOW', 'NORMAL', 'HIGH', 'URGENT'])
  priority?: string;
}

