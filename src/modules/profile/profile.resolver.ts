import { Resolver, Query, Mutation, Args, Context } from "@nestjs/graphql";
import { ProfileService } from "./profile.service";
import { UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { ProfileType } from "./dto/profile.type";
import { ProfileInput } from "./dto/profile.input";

@Resolver(() => ProfileType)
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProfileResolver {
  constructor(private readonly service: ProfileService) {}

  // USER: Own profile
  @Query(() => ProfileType, { nullable: true })
  @Roles("admin", "ticket_handler", "user", "old_user")
  async userProfile(@Context() ctx) {
    return this.service.getByUserId(ctx.req.user.userId);
  }

  @Mutation(() => ProfileType)
  @Roles("admin", "ticket_handler", "user")
  async createProfile(
    @Args("input") input: ProfileInput,
    @Context() ctx
  ) {
    // UPSERT for own profile
    const normalizedInput = {
  ...input,
  plan_validity: input.plan_validity
    ? input.plan_validity.toISOString()
    : undefined,
};

    return this.service.createOrUpdate(ctx.req.user.userId, normalizedInput);
  }

  @Mutation(() => ProfileType)
  @Roles("admin", "ticket_handler", "user")
  async updateProfile(
    @Args("input") input: ProfileInput,
    @Context() ctx
  ) {
    return this.service.update(ctx.req.user.userId, input);
  }

  @Mutation(() => ProfileType)
  @Roles("admin", "ticket_handler", "user")
  async upsertProfile(
    @Args("input") input: ProfileInput,
    @Context() ctx
  ) {
    const normalizedInput = {
  ...input,
  plan_validity: input.plan_validity
    ? input.plan_validity.toISOString()
    : undefined,
};

    return this.service.createOrUpdate(ctx.req.user.userId, normalizedInput);
  }

  // ADMIN/TICKET_HANDLER: Create or update any user profile (UPSERT)
  @Mutation(() => ProfileType)
  @Roles("admin", "ticket_handler")
  async createOrUpdateProfileById(
    @Args("userId") userId: number,
    @Args("input") input: ProfileInput
  ) {
    const normalizedInput = {
  ...input,
  plan_validity: input.plan_validity
    ? input.plan_validity.toISOString()
    : undefined,
};

    return this.service.createOrUpdate(userId, normalizedInput);
  }

  @Mutation(() => ProfileType)
  @Roles("admin", "ticket_handler")
  async updateProfileById(
    @Args("userId") userId: number,
    @Args("input") input: ProfileInput
  ) {
    return this.service.update(userId, input);
  }

  // ADMIN: Get all users with profiles
  @Query(() => [ProfileType])
  @Roles("admin", "ticket_handler")
  async allUserProfiles() {
    return this.service.getAllWithProfiles();
  }

  // Delete own profile
  @Mutation(() => Boolean)
  @Roles("admin", "user")
  async deleteProfile(@Context() ctx) {
    const result = await this.service.delete(ctx.req.user.userId);
    return result.deleted;
  }

  // ADMIN: Delete any user profile
  @Mutation(() => Boolean)
  @Roles("admin")
  async deleteProfileById(@Args("userId") userId: number) {
    const result = await this.service.delete(userId);
    return result.deleted;
  }
}