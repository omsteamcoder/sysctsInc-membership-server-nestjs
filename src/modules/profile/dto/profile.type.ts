import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class ProfileType {
  @Field(type => Int)
  user_id!: number;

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
  membership_type?: string;

  @Field(type => Int, { nullable: true })
  package_id?: number;

  @Field({ nullable: true })
  package_validity?: Date;

  @Field({ nullable: true })
  crypto_wallet?: string;

  @Field({ nullable: true })
  crypto_exchange?: string;
}
