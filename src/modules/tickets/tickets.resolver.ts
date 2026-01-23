import { Resolver, Query, Mutation, Args, Int, Context } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { TicketsService } from './tickets.service';
import { TicketType } from './dto/ticket.type';
import { CreateTicketInput } from './dto/create-ticket.input';
import { UpdateTicketInput } from './dto/update-ticket.input';
import { TicketCommentType } from './dto/ticket-comment.type';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@Resolver(() => TicketType)
@UseGuards(JwtAuthGuard, RolesGuard)
export class TicketsResolver {
  constructor(private readonly ticketsService: TicketsService) {}

  @Query(() => [TicketType], { name: 'tickets' })
  @Roles('admin')
  findAll() {
    return this.ticketsService.findAll();
  }

  @Query(() => [TicketType], { name: 'myTickets' })
  @Roles('admin', 'user')
  myTickets(@Context() context: any) {
    return this.ticketsService.getByUserId(context.req.user.userId);
  }

  @Query(() => TicketType, { name: 'ticket' })
  @Roles('admin', 'user')
  findOne(@Args('id', { type: () => Int }) id: number) {
    return this.ticketsService.findOne(id);
  }

  @Mutation(() => TicketType)
  @Roles('admin', 'user')
  createTicket(
    @Args('data') data: CreateTicketInput,
    @Context() context: any
  ) {
    const input = { ...data, user_id: context.req.user.userId };
    return this.ticketsService.create(input);
  }

  @Mutation(() => TicketType)
  @Roles('admin', 'user')
  updateTicket(
    @Args('id', { type: () => Int }) id: number,
    @Args('data') data: UpdateTicketInput,
    @Context() context: any
  ) {
    return this.ticketsService.update(id, data, context.req.user);
  }

  @Mutation(() => TicketCommentType)
  @Roles('admin', 'user')
  addTicketComment(
    @Args('ticket_id', { type: () => Int }) ticketId: number,
    @Args('comment') comment: string,
    @Context() context: any
  ) {
    return this.ticketsService.addComment(ticketId, context.req.user.userId, comment);
  }

  @Query(() => [TicketCommentType])
  @Roles('admin', 'user')
  getTicketComments(@Args('ticket_id', { type: () => Int }) ticketId: number) {
    return this.ticketsService.getComments(ticketId);
  }
}