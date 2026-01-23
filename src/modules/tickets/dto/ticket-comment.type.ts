import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class TicketCommentType {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  ticket_id!: number;

  @Field(() => Int)
  user_id!: number;

  @Field()
  comment!: string;

  @Field()
  created_at!: Date;

  // Joined fields
  @Field({ nullable: true })
  user_name?: string;

  @Field({ nullable: true })
  user_email?: string;
}