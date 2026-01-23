import { ObjectType, Field, Int } from "@nestjs/graphql";

@ObjectType()
export class TourStatsType {
  @Field(() => Int)
  totalTours!: number;

  @Field(() => Int)
  activeTours!: number;

  @Field(() => Int)
  totalBookings!: number;

  @Field(() => Int)
  totalCategories!: number;

  @Field(() => Int)
  totalRevenue!: number;
}
