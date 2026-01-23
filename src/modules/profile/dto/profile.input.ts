import { InputType, Field } from '@nestjs/graphql';

@InputType()
export class ProfileInput {
  @Field({ nullable: true })
  address?: string;

  @Field({ nullable: true })
  city?: string;

  @Field({ nullable: true })
  state?: string;

  @Field({ nullable: true })
  country?: string;

  @Field({ nullable: true })
  pincode?: string;

  @Field({ nullable: true })
  membership_type?: string; // Normal / Freelance / Legacy1000

  @Field({ nullable: true })
  plan_id?: number;

  @Field(() => Date, { nullable: true })
  plan_validity?: Date;

  @Field({ nullable: true })
  crypto_wallet?: string;

  @Field({ nullable: true })
  crypto_exchange?: string;
}
