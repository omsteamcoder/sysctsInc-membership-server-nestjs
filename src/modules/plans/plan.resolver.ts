import { Resolver, Query, Mutation, Args, Int } from "@nestjs/graphql";
import { UseGuards } from "@nestjs/common";
import { plansService } from "./plan.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { planType } from "./dto/plan.type";
import { CreateplanInput } from "./dto/create-plan.input";
import { UpdateplanInput } from "./dto/update-plan.input";

@Resolver(() => planType)
@UseGuards(JwtAuthGuard, RolesGuard)
export class plansResolver {
  constructor(private readonly plansService: plansService) {}

  @Query(() => [planType])
  @Roles("admin")
  plans(@Args("active", { nullable: true }) active?: boolean) {
    return this.plansService.findAll(active);
  }

  @Query(() => planType)
  @Roles("admin")
  plan(@Args("id", { type: () => Int }) id: number) {
    return this.plansService.findOne(id);
  }

  @Mutation(() => planType)
  @Roles("admin")
  createplan(@Args("data") data: CreateplanInput) {
    return this.plansService.create(data);
  }

  @Mutation(() => planType)
  @Roles("admin")
  updateplan(
    @Args("id", { type: () => Int }) id: number,
    @Args("data") data: UpdateplanInput,
  ) {
    return this.plansService.update(id, data);
  }

  @Mutation(() => planType)
  @Roles("admin")
  deleteplan(@Args("id", { type: () => Int }) id: number) {
    return this.plansService.delete(id);
  }

  @Mutation(() => planType)
  @Roles("admin")
  toggleplanActive(@Args("id", { type: () => Int }) id: number) {
    return this.plansService.toggleActive(id);
  }
}
