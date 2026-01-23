import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class TicketType {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  user_id!: number;

  @Field()
  subject!: string;

  @Field()
  description!: string;

  @Field({ nullable: true })
  category?: string;

  @Field()
  status!: string;

  @Field()
  priority!: string;

  @Field(() => Int, { nullable: true })
  assigned_admin?: number;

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
  admin_name?: string;

  @Field({ nullable: true })
  admin_email?: string;
}