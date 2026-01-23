import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class AuditLogType {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  admin_id!: number;

  @Field()
  action!: string;

  @Field(() => Int, { nullable: true })
  target_user_id?: number;

  @Field(() => GraphQLJSON, { nullable: true })
  details?: any;

  @Field()
  created_at!: Date;

  // Joined fields
  @Field({ nullable: true })
  admin_name?: string;

  @Field({ nullable: true })
  admin_email?: string;

  @Field({ nullable: true })
  target_user_name?: string;

  @Field({ nullable: true })
  target_user_email?: string;
}

// JSON scalar for GraphQL
import { GraphQLJSON } from 'graphql-type-json';