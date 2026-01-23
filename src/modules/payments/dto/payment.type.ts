import { ObjectType, Field, Int, Float } from '@nestjs/graphql';

@ObjectType()
export class PaymentType {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  user_id!: number;

  @Field(() => Int)
  plan_id!: number;

  @Field(() => Float)
  amount!: number;

  @Field()
  payment_method!: string;

  @Field()
  status!: string;

  @Field({ nullable: true })
  invoice_link?: string;

  @Field()
  created_at!: Date;

  @Field()
  updated_at!: Date;

  // Joined fields
  @Field({ nullable: true })
  user_name?: string;

  @Field({ nullable: true })
  user_email?: string;

  @Field({ nullable: true })
  plan_name?: string;

  @Field({ nullable: true })
  plan_type?: string;
}