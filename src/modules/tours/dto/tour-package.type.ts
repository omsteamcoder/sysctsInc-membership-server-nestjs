import { ObjectType, Field, Int, Float } from '@nestjs/graphql';

@ObjectType()
class DestinationType {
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
}

@ObjectType()
class DepartureType {
  @Field(() => Int)
  id!: number;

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
}

@ObjectType()
class ItineraryDayType {
  @Field(() => Int)
  id!: number;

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

  @Field(() => [String])
  activities!: string[];

  @Field({ nullable: true })
  distance_covered?: string;

  @Field(() => [String])
  images!: string[];
}

@ObjectType()
class ReviewType {
  @Field(() => Int)
  id!: number;

  @Field(() => Int)
  user_id!: number;

  @Field({ nullable: true })
  user_name?: string;

  @Field(() => Int)
  rating!: number;

  @Field({ nullable: true })
  title?: string;

  @Field({ nullable: true })
  review?: string;

  @Field()
  is_verified!: boolean;

  @Field()
  created_at!: Date;
}

@ObjectType()
export class TourPackageType {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field()
  slug!: string;

  @Field(() => Int)
  category_id!: number;

  @Field()
  category_name!: string;

  @Field()
  category_slug!: string;

  @Field({ nullable: true })
  short_description?: string;

  @Field({ nullable: true })
  detailed_description?: string;

  @Field(() => Int)
  duration_days!: number;

  @Field(() => Int)
  duration_nights!: number;

  @Field()
  difficulty_level!: string;

  @Field(() => Int)
  min_participants!: number;

  @Field(() => Int, { nullable: true })
  max_participants?: number;

  @Field(() => Float)
  base_price!: number;

  @Field(() => Float, { nullable: true })
  discounted_price?: number;

  @Field()
  is_discount_active!: boolean;

  @Field(() => Float)
  commission_percentage!: number;

  @Field(() => [String])
  includes!: string[];

  @Field(() => [String])
  excludes!: string[];

  @Field(() => [String])
  highlights!: string[];

  @Field(() => [String])
  itinerary!: string[];

  @Field({ nullable: true })
  main_image?: string;

  @Field(() => [String])
  gallery!: string[];

  @Field(() => [DestinationType])
  destinations!: DestinationType[];

  @Field(() => [DepartureType])
  departures!: DepartureType[];

  @Field(() => [ItineraryDayType], { nullable: true })
  itinerary_days?: ItineraryDayType[];

  @Field(() => [ReviewType], { nullable: true })
  reviews?: ReviewType[];

  @Field()
  is_active!: boolean;

  @Field()
  is_featured!: boolean;

  @Field()
  is_best_seller!: boolean;

  @Field({ nullable: true })
  meta_title?: string;

  @Field({ nullable: true })
  meta_description?: string;

  @Field(() => [String])
  meta_keywords!: string[];

  @Field()
  created_at!: Date;

  @Field()
  updated_at!: Date;
}