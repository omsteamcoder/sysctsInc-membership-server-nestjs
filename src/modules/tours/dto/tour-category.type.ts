import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class TourCategoryType {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field()
  slug!: string;

  @Field({ nullable: true })
  description?: string;

  @Field({ nullable: true })
  image_url?: string;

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