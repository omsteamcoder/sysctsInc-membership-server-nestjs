import { InputType, Field } from "@nestjs/graphql";

@InputType()
export class UpdateTourDestinationInput {
  @Field({ nullable: true })
  name?: string;

  @Field({ nullable: true })
  slug?: string;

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

  @Field({ nullable: true })
  is_popular?: boolean;

  @Field({ nullable: true })
  is_active?: boolean;

  @Field({ nullable: true })
  meta_title?: string;

  @Field({ nullable: true })
  meta_description?: string;
}