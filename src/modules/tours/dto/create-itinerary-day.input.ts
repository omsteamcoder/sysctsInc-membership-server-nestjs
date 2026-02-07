import { InputType, Field, Int } from "@nestjs/graphql";

@InputType()
export class CreateItineraryDayInput {
  @Field(() => Int)
  tour_package_id!: number;

  @Field(() => Int)
  day_number!: number;

  @Field()
  title!: string;

  @Field()
  description!: string;

  @Field({ nullable: true })
  accommodation_type?: string;

  @Field({ nullable: true })
  meal_plan?: string;

  @Field(() => [String], { nullable: true })
  activities?: string[];

  @Field({ nullable: true })
  distance_covered?: string;

  @Field(() => [String], { nullable: true })
  images?: string[];

  @Field(() => Int, { nullable: true })
  display_order?: number;
}
