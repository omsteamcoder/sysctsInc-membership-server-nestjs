import { ObjectType, Field, Int } from '@nestjs/graphql';
import { AuditLogType } from './audit-log.type';

@ObjectType()
export class AuditLogsResponseType {
  @Field(() => [AuditLogType])
  logs!: AuditLogType[];

  @Field(() => Int)
  total!: number;

  @Field(() => Int)
  page!: number;

  @Field(() => Int)
  limit!: number;

  @Field(() => Int)
  totalPages!: number;
}