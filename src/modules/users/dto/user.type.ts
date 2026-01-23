import { ObjectType, Field, Int } from "@nestjs/graphql";

@ObjectType()
export class UserType {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field()
  email!: string;

  @Field({ nullable: true })
  mobile?: string;

  @Field(() => Int, { nullable: true })
  role_id?: number;

  @Field({ nullable: true })
  role_name?: string;

  @Field({ nullable: true })
  permissions?: string;

  @Field()
  legacy_user_flag!: boolean;

  @Field({ nullable: true })
  registration_source?: string;

  @Field({ nullable: true })
  mobile_verified?: boolean;

  @Field({ nullable: true })
  pan_number?: string;

  @Field({ nullable: true })
  device_id?: string;

  @Field({ nullable: true })
  last_login_at?: Date;

  @Field(() => Int, { nullable: true })
  login_count?: number;

  @Field()
  created_at!: Date;

  @Field({ nullable: true })
  updated_at?: Date;

  @Field({ nullable: true })
  email_verified?: boolean;

  @Field()
  hasPassword!: boolean;

  @Field()
  can_login!: boolean;

  @Field()
  has_profile!: boolean;

  @Field({ nullable: true })
  referral_code?: string;

  @Field()
  individual_no?: string;
}
