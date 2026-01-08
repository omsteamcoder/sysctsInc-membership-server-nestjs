import { Resolver, Query, Args, Mutation } from "@nestjs/graphql";
import { UseGuards } from "@nestjs/common";
import { UsersService } from "./users.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { UserType } from "./dto/user.type";
import { UpdateUserInput } from "./dto/update-user.input";
import { CreateUserInput } from "./dto/create-user.input";

@Resolver(() => UserType)
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersResolver {
  constructor(private readonly usersService: UsersService) {}

  @Query(() => [UserType])
  @Roles("admin")
  users() {
    return this.usersService.getAll();
  }

  @Query(() => UserType)
  @Roles("admin", "student")
  user(@Args("id") id: number) {
    return this.usersService.getById(id);
  }

  @Mutation(() => UserType)
  @Roles("admin")
  updateUser(@Args("id") id: number, @Args("data") data: UpdateUserInput) {
    return this.usersService.update(id, data);
  }

  @Mutation(() => UserType)
  @Roles("admin")
  createUser(@Args("data") data: CreateUserInput) {
    // Validate required fields
    if (!data.email || !data.password) {
      throw new Error("Email and password are required");
    }

    const createData = {
      full_name: data.full_name || data.email.split('@')[0], // Use email prefix as fallback
      email: data.email,
      mobile: data.mobile || undefined,
      password: data.password,
      role_id: data.role_id || undefined,
      legacy_user_flag: data.legacy_user_flag || false,
      registration_source: data.registration_source || 'web',
    };

    return this.usersService.create(createData);
  }

  // NEW: Enable user login (GraphQL)
  @Mutation(() => UserType)
  @Roles("admin")
  async enableUser(
    @Args("id") id: number,
    @Args("temporaryPassword", { nullable: true }) temporaryPassword?: string
  ) {
    return this.usersService.enableUser(id, temporaryPassword);
  }

  // NEW: Disable user login (GraphQL)
  @Mutation(() => UserType)
  @Roles("admin")
  async disableUser(@Args("id") id: number) {
    return this.usersService.disableUser(id);
  }

  @Mutation(() => Boolean)
  @Roles("admin")
  deleteUser(@Args("id") id: number) {
    return this.usersService.delete(id);
  }
}