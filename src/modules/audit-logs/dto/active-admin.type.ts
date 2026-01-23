import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class ActiveAdminType {
  @Field(() => Int)
  admin_id!: number;

  @Field()
  admin_name!: string;

  @Field()
  admin_email!: string;

  @Field(() => Int)
  action_count!: number;
}