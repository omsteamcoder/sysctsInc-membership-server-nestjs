import {
  Controller,
  Get,
  Headers,
  Post,
  Req,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  Request,
  UseInterceptors,
  ClassSerializerInterceptor,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { PaymentsService } from "./payments.service";
import { CreatePaymentDto } from "./dto/create-payment.dto";
import { UpdatePaymentDto } from "./dto/update-payment.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import * as crypto from "crypto";

@Controller("payments")
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(ClassSerializerInterceptor)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  @Roles("admin", "user")
  create(@Body() createPaymentDto: CreatePaymentDto) {
    return this.paymentsService.create(createPaymentDto);
  }

  @Get()
  @Roles("admin")
  findAll(
    @Query("userId") userId?: string,
    @Query("status") status?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
  ) {
    const filters: any = {};
    if (status) filters.status = status;
    if (startDate) filters.startDate = new Date(startDate);
    if (endDate) filters.endDate = new Date(endDate);

    const userIdNum = userId ? parseInt(userId, 10) : undefined;
    return this.paymentsService.findAll(userIdNum, filters);
  }

  @Get("my-payments")
  @Roles("admin", "user")
  getMyPayments(
    @Request() req,
    @Query("status") status?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
  ) {
    const filters: any = {};
    if (status) filters.status = status;
    if (startDate) filters.startDate = new Date(startDate);
    if (endDate) filters.endDate = new Date(endDate);

    return this.paymentsService.getByUserId(req.user.userId, filters);
  }

  @Get("history")
  @Roles("admin", "user")
  getPaymentHistory(@Request() req) {
    return this.paymentsService.getUserPaymentHistory(req.user.userId);
  }

  @Get("user/:userId")
  @Roles("admin")
  getByUser(
    @Param("userId", ParseIntPipe) userId: number,
    @Query("status") status?: string,
  ) {
    const filters = status ? { status } : undefined;
    return this.paymentsService.getByUserId(userId, filters);
  }

  @Get(":id")
  @Roles("admin", "user")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.paymentsService.findOne(id);
  }

  @Put(":id")
  @Roles("admin")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() updatePaymentDto: UpdatePaymentDto,
  ) {
    return this.paymentsService.update(id, updatePaymentDto);
  }

  @Put(":id/status")
  @Roles("admin")
  updateStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body("status") status: string,
  ) {
    return this.paymentsService.updateStatus(id, status);
  }

  @Get("stats/summary")
  @Roles("admin")
  getStats() {
    return this.paymentsService.getStats();
  }
  @Post("razorpay/order")
  @Roles("admin", "user", "old_user")
  async createRazorpayOrder(
    @Body() body: { plan_id: number; amount: number },
    @Request() req,
  ) {
    // For users, use their own ID; for admins, they can specify user_id
    const userId = req.user.userId;

    return this.paymentsService.createRazorpayOrder({
      user_id: userId,
      plan_id: body.plan_id,
      amount: body.amount,
    });
  }

  @Post("webhook")
  async razorpayWebhook(
    @Req() req: Request,
    @Headers("x-razorpay-signature") signature: string,
  ) {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET!;

    const body = JSON.stringify(req.body);
    const shasum = crypto.createHmac("sha256", webhookSecret);
    shasum.update(body);
    const digest = shasum.digest("hex");

    if (digest !== signature) {
      throw new BadRequestException("Invalid webhook signature");
    }

    return { status: "ok" };
  }

  @Post("razorpay/verify")
  @Roles("admin", "user", "old_user")
  async verifyPayment(
    @Body()
    body: {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    },
  ) {
    return this.paymentsService.verifyAndProcessPayment(body);
  }

  @Post(":id/refund")
  @Roles("admin")
  async refundPayment(@Param("id", ParseIntPipe) id: number, @Request() req) {
    return this.paymentsService.refundPayment(id, req.user.userId);
  }

  @Get(":id/invoice")
  @Roles("admin", "user")
  async getInvoice(@Param("id", ParseIntPipe) id: number, @Request() req) {
    const payment = await this.paymentsService.findOne(id);

    // Check if user is authorized to view this invoice
    if (req.user.role !== "admin" && payment.user_id !== req.user.userId) {
      throw new UnauthorizedException("Not authorized to view this invoice");
    }

    if (!payment.invoice_link) {
      throw new NotFoundException("Invoice not found for this payment");
    }

    // Return the invoice URL
    return {
      invoice_url: `${process.env.APP_URL}${payment.invoice_link}`,
      payment_id: payment.id,
      amount: payment.amount,
      status: payment.status,
    };
  }
}
