import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class AuditLogStatsType {
  @Field()
  date!: string;

  @Field(() => Int)
  count!: number;
}