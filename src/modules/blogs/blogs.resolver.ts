import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { BlogsService } from './blogs.service';
import { BlogInput } from './dto/blog.input';
import { BlogType } from './dto/blog.type';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UseGuards } from '@nestjs/common';

@Resolver(() => BlogType)
@UseGuards(JwtAuthGuard, RolesGuard)
export class BlogsResolver {
  constructor(private readonly service: BlogsService) {}

  // Public queries
  @Query(() => [BlogType])
  async blogs() {
    return this.service.findAll();
  }

  @Query(() => BlogType)
  async blog(@Args('slug') slug: string) {
    return this.service.findBySlug(slug);
  }

  // Admin mutations
  @Mutation(() => BlogType)
  @Roles('admin')
  async createBlog(@Args('input') input: BlogInput) {
    return this.service.create(input);
  }

  @Mutation(() => BlogType)
  @Roles('admin')
  async updateBlog(@Args('slug') slug: string, @Args('input') input: BlogInput) {
    return this.service.update(slug, input);
  }

  @Mutation(() => Boolean)
  @Roles('admin')
  async deleteBlog(@Args('slug') slug: string) {
    return this.service.delete(slug);
  }
}
