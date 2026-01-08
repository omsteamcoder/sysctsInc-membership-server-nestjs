import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class BlogDto {
  @Field(() => Int)
  id?: number;

  @Field()
  slug?: string;

  @Field()
  title?: string;

  @Field({ nullable: true })
  excerpt?: string;

  @Field({ nullable: true })
  author?: string;

  @Field({ nullable: true })
  date?: string;

  @Field({ nullable: true })
  readTime?: string;

  @Field({ nullable: true })
  category?: string;

  @Field({ nullable: true })
  image?: string;

  @Field({ nullable: true })
  content?: string;

  @Field({ nullable: true })
  metaTitle?: string;

  @Field({ nullable: true })
  metaDescription?: string;

    @Field(() => [String], { nullable: true })
    metaKeywords?: string[];


  @Field({ nullable: true })
  featured?: boolean;

  @Field()
  createdAt?: Date;

  @Field()
  updatedAt?: Date;
}
