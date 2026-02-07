import { Field, ObjectType, Int } from "@nestjs/graphql";

@ObjectType()
export class TourDepartureType {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  tour_package_id!: number;

  @Field()
  departure_date!: Date;

  @Field()
  end_date!: Date;

  @Field(() => Int)
  seats_available!: number;

  @Field(() => Int)
  seats_booked!: number;

  @Field()
  is_active!: boolean;

  @Field(() => Int)
  cut_off_days!: number;

  @Field({ nullable: true })
  special_notes?: string;

  @Field()
  created_at!: Date;

  @Field()
  updated_at!: Date;
}