import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  Request,
} from "@nestjs/common";
import { TicketsService } from "./tickets.service";
import { CreateTicketDto } from "./dto/create-ticket.dto";
import { UpdateTicketDto } from "./dto/update-ticket.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";

@Controller("tickets")
@UseGuards(JwtAuthGuard, RolesGuard)
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  @Roles("admin", "user")
  create(@Body() createTicketDto: CreateTicketDto, @Request() req) {
    // If user_id not provided, use current user's ID
    if (!createTicketDto.user_id && req.user) {
      createTicketDto.user_id = req.user.userId;
    }
    return this.ticketsService.create(createTicketDto);
  }

  @Get()
  @Roles("admin")
  findAll(
    @Query("status") status?: string,
    @Query("priority") priority?: string,
    @Query("category") category?: string,
    @Query("assigned_admin") assigned_admin?: string,
    @Query("user_id") user_id?: string,
    @Query("search") search?: string,
  ) {
    const filters: any = {};
    if (status) filters.status = status;
    if (priority) filters.priority = priority;
    if (category) filters.category = category;
    if (assigned_admin) filters.assigned_admin = parseInt(assigned_admin, 10);
    if (user_id) filters.user_id = parseInt(user_id, 10);
    if (search) filters.search = search;

    return this.ticketsService.findAll(filters);
  }

  @Get("my-tickets")
  @Roles("admin", "user")
  getMyTickets(@Request() req) {
    return this.ticketsService.getByUserId(req.user.userId);
  }

  @Get("user/:userId")
  @Roles("admin")
  getByUser(@Param("userId", ParseIntPipe) userId: number) {
    return this.ticketsService.getByUserId(userId);
  }

  @Get(":id")
  @Roles("admin", "user")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.ticketsService.findOne(id);
  }

  @Put(":id")
  @Roles("admin", "user")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateTicketDto: UpdateTicketDto,
    @Request() req,
  ) {
    return this.ticketsService.update(id, updateTicketDto, req.user);
  }

  @Put(":id/assign")
  @Roles("admin")
  assignToAdmin(
    @Param("id", ParseIntPipe) id: number,
    @Body("admin_id", ParseIntPipe) adminId: number,
  ) {
    return this.ticketsService.assignToAdmin(id, adminId);
  }

  @Put(":id/status")
  @Roles("admin")
  updateStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body("status") status: string,
  ) {
    return this.ticketsService.updateStatus(id, status);
  }

  @Post(":id/comments")
  @Roles("admin", "user")
  addComment(
    @Param("id", ParseIntPipe) id: number,
    @Body("comment") comment: string,
    @Request() req,
  ) {
    return this.ticketsService.addComment(id, req.user, comment);
  }

  @Get(":id/comments")
  @Roles("admin", "user")
  getComments(@Param("id", ParseIntPipe) id: number) {
    return this.ticketsService.getComments(id);
  }

  @Get("stats/summary")
  @Roles("admin")
  getStats() {
    return this.ticketsService.getStats();
  }

  @Get("stats/priority")
  @Roles("admin")
  getPriorityStats() {
    return this.ticketsService.getPriorityStats();
  }
}
