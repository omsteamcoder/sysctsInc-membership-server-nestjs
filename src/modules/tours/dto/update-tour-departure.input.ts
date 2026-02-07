import { InputType, Field, Int } from "@nestjs/graphql";

@InputType()
export class UpdateTourDepartureInput {
  @Field({ nullable: true })
  departure_date?: Date;

  @Field({ nullable: true })
  end_date?: Date;

  @Field(() => Int, { nullable: true })
  seats_available?: number;

  @Field(() => Int, { nullable: true })
  cut_off_days?: number;

  @Field({ nullable: true })
  special_notes?: string;

  @Field({ nullable: true })
  is_active?: boolean;
}