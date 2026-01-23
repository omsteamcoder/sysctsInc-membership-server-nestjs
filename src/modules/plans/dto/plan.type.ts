import { ObjectType, Field, Int, Float } from '@nestjs/graphql';

@ObjectType()
export class planType {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field()
  type!: string;

  @Field(() => Float)
  price!: number;

  @Field(() => Int)
  validity_months!: number;

  @Field()
  is_active!: boolean;

  @Field()
  created_at!: Date;

  @Field()
  updated_at!: Date;
}