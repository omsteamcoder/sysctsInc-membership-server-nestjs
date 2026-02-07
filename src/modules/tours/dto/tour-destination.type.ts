import { Field, ObjectType, Int } from "@nestjs/graphql";

@ObjectType()
export class TourDestinationType {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field()
  slug!: string;

  @Field({ nullable: true })
  state?: string;

  @Field({ nullable: true })
  description?: string;

  @Field({ nullable: true })
  highlights?: string;

  @Field({ nullable: true })
  best_time_to_visit?: string;

  @Field({ nullable: true })
  image_url?: string;

  @Field(() => [String], { nullable: true })
  gallery?: string[];

  @Field()
  is_popular!: boolean;

  @Field()
  is_active!: boolean;

  @Field(() => Int)
  display_order!: number;

  @Field({ nullable: true })
  meta_title?: string;

  @Field({ nullable: true })
  meta_description?: string;

  @Field()
  created_at!: Date;

  @Field()
  updated_at!: Date;
}