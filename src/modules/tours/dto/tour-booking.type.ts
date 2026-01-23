import { ObjectType, Field, Int, Float } from '@nestjs/graphql';

@ObjectType()
class ParticipantType {
  @Field()
  full_name!: string;

  @Field(() => Int)
  age!: number;

  @Field({ nullable: true })
  gender?: string;

  @Field({ nullable: true })
  id_proof_type?: string;

  @Field({ nullable: true })
  id_proof_number?: string;

  @Field({ nullable: true })
  emergency_contact?: string;

  @Field({ nullable: true })
  medical_conditions?: string;

  @Field({ nullable: true })
  dietary_preferences?: string;

  @Field({ nullable: true })
  room_sharing_preference?: string;
}

@ObjectType()
export class TourBookingType {
  @Field(() => Int)
  id!: number;

  @Field()
  booking_reference!: string;

  @Field(() => Int)
  user_id!: number;

  @Field(() => Int)
  tour_package_id!: number;

  @Field(() => Int)
  departure_id!: number;

  @Field()
  tour_name!: string;

  @Field()
  tour_slug!: string;

  @Field({ nullable: true })
  tour_image?: string;

  @Field(() => Date)
  departure_date!: Date;

  @Field(() => Date)
  end_date!: Date;

  @Field(() => Int)
  total_participants!: number;

  @Field(() => [ParticipantType])
  participants_details!: ParticipantType[];

  @Field({ nullable: true })
  special_requirements?: string;

  @Field(() => Float)
  package_price_per_person!: number;

  @Field(() => Float)
  total_amount!: number;

  @Field(() => Float)
  discount_amount!: number;

  @Field(() => Float)
  final_amount!: number;

  @Field(() => Float)
  commission_amount!: number;

  @Field()
  payment_status!: string;

  @Field({ nullable: true })
  payment_method?: string;

  @Field({ nullable: true })
  payment_id?: string;

  @Field()
  booking_status!: string;

  @Field({ nullable: true })
  cancellation_reason?: string;

  @Field({ nullable: true })
  cancellation_date?: Date;

  @Field({ nullable: true })
  admin_notes?: string;

  @Field()
  created_at!: Date;

  @Field()
  updated_at!: Date;
}