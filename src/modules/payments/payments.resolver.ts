import { Resolver, Query, Mutation, Args, Int, Float,ObjectType,Field} from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PaymentType } from './dto/payment.type';
import { CreatePaymentInput } from './dto/create-payment.input';
import { UpdatePaymentInput } from './dto/update-payment.input';

@Resolver(() => PaymentType)
@UseGuards(JwtAuthGuard, RolesGuard)
export class PaymentsResolver {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Query(() => [PaymentType])
  @Roles('admin')
  payments(
    @Args('userId', { type: () => Int, nullable: true }) userId?: number,
    @Args('status', { nullable: true }) status?: string,
  ) {
    const filters = status ? { status } : undefined;
    return this.paymentsService.findAll(userId, filters);
  }

  @Query(() => [PaymentType])
  @Roles('admin', 'user')
  myPayments(
    @Args('status', { nullable: true }) status?: string,
  ) {
    // Note: In GraphQL, you'll need to get userId from context
    // This would require modifying to get userId from GraphQL context
    throw new Error('Use REST endpoint for user-specific payments');
  }

  @Query(() => PaymentType)
  @Roles('admin', 'user')
  payment(@Args('id', { type: () => Int }) id: number) {
    return this.paymentsService.findOne(id);
  }

  @Mutation(() => PaymentType)
  @Roles('admin', 'user')
  createPayment(@Args('data') data: CreatePaymentInput) {
    return this.paymentsService.create(data);
  }

  @Mutation(() => PaymentType)
  @Roles('admin')
  updatePayment(
    @Args('id', { type: () => Int }) id: number,
    @Args('data') data: UpdatePaymentInput,
  ) {
    return this.paymentsService.update(id, data);
  }

  @Mutation(() => PaymentType)
  @Roles('admin')
  updatePaymentStatus(
    @Args('id', { type: () => Int }) id: number,
    @Args('status') status: string,
  ) {
    return this.paymentsService.updateStatus(id, status);
  }

  @Query(() => [PaymentStatsType])
  @Roles('admin')
  paymentStats() {
    return this.paymentsService.getStats();
  }
}

@ObjectType()
export class PaymentStatsType {
  @Field()
  status!: string;

  @Field(() => Int)
  count!: number;

  @Field(() => Float)
  total_amount!: number;
}