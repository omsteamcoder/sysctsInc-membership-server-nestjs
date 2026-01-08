import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType('Blog')
export class BlogType {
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
  content?: string;

  @Field({ nullable: true })
  readTime?: string;

  @Field({ nullable: true })
  category?: string;

  @Field({ nullable: true })
  image?: string;

  @Field({ nullable: true })
  featured?: boolean;

  // --- SEO fields ---
  @Field({ nullable: true })
  metaTitle?: string;

  @Field({ nullable: true })
  metaDescription?: string;

  @Field(() => [String], { nullable: true })
  metaKeywords?: string[];

  @Field({ nullable: true })
  createdAt?: Date;

  @Field({ nullable: true })
  updatedAt?: Date;
}
