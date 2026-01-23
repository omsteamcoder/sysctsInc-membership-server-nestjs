import { InputType, Field, Int } from "@nestjs/graphql";

@InputType()
export class CreateTourCategoryInput {
  @Field()            // ✅ NOT nullable
  name!: string;

  @Field()            // ✅ NOT nullable
  slug!: string;

  @Field({ nullable: true })
  description?: string;

  @Field({ nullable: true })
  image_url?: string;

  @Field(() => Int, { nullable: true })
  display_order?: number;

  @Field({ nullable: true })
  meta_title?: string;

  @Field({ nullable: true })
  meta_description?: string;

  @Field({ nullable: true })
  is_active?: boolean;
}
