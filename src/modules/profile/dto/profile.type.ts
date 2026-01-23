import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class ProfileType {
  @Field(() => Int) id!: number;
  @Field(() => Int) user_id!: number;
  @Field({ nullable: true }) name?: string; // From users join
  @Field({ nullable: true }) email?: string; // From users join
  @Field({ nullable: true }) mobile?: string; // From users join
  @Field({ nullable: true }) pan_number?: string; // From users join
  
  @Field({ nullable: true }) address?: string;
  @Field({ nullable: true }) city?: string;
  @Field({ nullable: true }) state?: string;
  @Field({ nullable: true }) country?: string;
  @Field({ nullable: true }) pincode?: string;
  @Field({ nullable: true }) dob?: string;
  @Field({ nullable: true }) gender?: string;
  @Field({ nullable: true }) profile_picture?: string;
  @Field({ nullable: true }) marital_status?: string;
  @Field({ nullable: true }) nationality?: string;
  @Field({ nullable: true }) membership_type?: string;
  @Field(() => Int, { nullable: true }) plan_id?: number;
  @Field({ nullable: true }) plan_validity?: Date;
  @Field({ nullable: true }) crypto_wallet?: string;
  @Field({ nullable: true }) crypto_exchange?: string;
  @Field(() => Boolean) wallet_locked: boolean = false;
  @Field(() => Boolean) exchange_locked: boolean = false;
}