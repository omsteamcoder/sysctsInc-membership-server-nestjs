import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Query,
} from "@nestjs/common";
import { RolesService } from "./roles.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("roles")
@UseGuards(JwtAuthGuard, RolesGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @Roles("admin")
  getAll(@Query() query: { name?: string }) {
    return this.rolesService.getAll(query);
  }

  @Get(":id")
  @Roles("admin")
  getById(@Param("id") id: number) {
    return this.rolesService.getById(id);
  }

  @Post()
  @Roles("admin")
  create(
    @Body() body: {
      name: string;
      description?: string;
      permissions: any; // JSONB
    }
  ) {
    return this.rolesService.create(body);
  }

  @Patch(":id")
  @Roles("admin")
  update(
    @Param("id") id: number,
    @Body() body: {
      name?: string;
      description?: string;
      permissions?: any;
    }
  ) {
    return this.rolesService.update(id, body);
  }

  @Delete(":id")
  @Roles("admin")
  async delete(@Param("id") id: number) {
    return this.rolesService.delete(id);
  }
}