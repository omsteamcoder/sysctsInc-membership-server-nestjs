import { Field, ObjectType, Int } from "@nestjs/graphql";

@ObjectType()
class TourStatsData {
  @Field(() => Int)
  active_tours!: number;

  @Field(() => Int)
  active_categories!: number;

  @Field(() => Int)
  active_destinations!: number;

  @Field(() => Int)
  confirmed_bookings!: number;

  @Field(() => Int)
  completed_bookings!: number;

  @Field(() => Int)
  total_revenue!: number;
}

@ObjectType()
class RecentBooking {
  @Field(() => Int)
  id!: number;

  @Field()
  booking_reference!: string;

  @Field()
  created_at!: Date;

  @Field(() => Int)
  final_amount!: number;

  @Field()
  tour_name!: string;

  @Field()
  user_name!: string;
}

@ObjectType()
export class TourStatsType {
  @Field(() => TourStatsData)
  stats!: TourStatsData;

  @Field(() => [RecentBooking])
  recent_bookings!: RecentBooking[];
}