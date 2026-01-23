import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
} from "@nestjs/common";
import { plansService } from "./plan.service";
import { CreateplanDto } from "./dto/create-plan.dto";
import { UpdateplanDto } from "./dto/update-plan.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("plans")
@UseGuards(JwtAuthGuard, RolesGuard)
export class plansController {
  constructor(private readonly plansService: plansService) {}

  @Post()
  @Roles("admin")
  create(@Body() createplanDto: CreateplanDto) {
    return this.plansService.create(createplanDto);
  }

  @Get()
  findAll(@Query("active") active?: string) {
    const activeOnly = active === "true";
    return this.plansService.findAll(activeOnly);
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.plansService.findOne(id);
  }

  @Put(":id")
  @Roles("admin")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateplanDto: UpdateplanDto,
  ) {
    return this.plansService.update(id, updateplanDto);
  }

  @Delete(":id")
  @Roles("admin")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.plansService.delete(id);
  }

  @Put(":id/toggle-active")
  @Roles("admin")
  toggleActive(@Param("id", ParseIntPipe) id: number) {
    return this.plansService.toggleActive(id);
  }
}
