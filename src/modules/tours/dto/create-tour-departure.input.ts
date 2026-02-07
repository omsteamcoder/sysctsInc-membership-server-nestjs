import { InputType, Field, Int } from "@nestjs/graphql";

@InputType()
export class CreateTourDepartureInput {
  @Field(() => Int)
  tour_package_id!: number;

  @Field()
  departure_date!: Date;

  @Field()
  end_date!: Date;

  @Field(() => Int)
  seats_available!: number;

  @Field(() => Int, { nullable: true })
  cut_off_days?: number;

  @Field({ nullable: true })
  special_notes?: string;

  @Field({ nullable: true })
  is_active?: boolean;
}