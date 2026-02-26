// razorpay.service.ts - UPDATEDs
import { Injectable, Logger } from "@nestjs/common";
import Razorpay from "razorpay";
import * as crypto from "crypto";

@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);
  private readonly razorpay: Razorpay;

  constructor() {
    this.razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }

  async createOrder(amount: number, currency: string, receipt: string) {
    try {
      const options = {
        amount: amount, // in paise
        currency: currency,
        receipt: receipt,
        payment_capture: 1, // Auto capture payment
        notes: {
          receipt_id: receipt,
        },
      };

      const order = await this.razorpay.orders.create(options);
      this.logger.log(`Razorpay order created: ${order.id}`);
      return order;
    } catch (error) {
      this.logger.error("Failed to create Razorpay order:", error);
      throw error;
    }
  }

  async verifyPaymentSignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): Promise<boolean> {
    const body = orderId + "|" + paymentId;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      throw new Error(
        "RAZORPAY_KEY_SECRET is not defined in environment variables",
      );
    }

    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(body)
      .digest("hex");
    return expectedSignature === signature;
  }

  async fetchPayment(paymentId: string) {
    try {
      const payment = await this.razorpay.payments.fetch(paymentId);
      return payment;
    } catch (error) {
      this.logger.error(`Failed to fetch payment ${paymentId}:`, error);
      throw error;
    }
  }

  async refundPayment(paymentId: string, amount?: number) {
    try {
      const refundData: any = {};
      if (amount) {
        refundData.amount = amount;
      }

      const refund = await this.razorpay.payments.refund(paymentId, refundData);
      this.logger.log(`Refund created: ${refund.id}`);
      return refund;
    } catch (error) {
      this.logger.error(`Failed to refund payment ${paymentId}:`, error);
      throw error;
    }
  }

  async fetchRefund(refundId: string) {
    try {
      const refund = await this.razorpay.refunds.fetch(refundId);
      return refund;
    } catch (error) {
      this.logger.error(`Failed to fetch refund ${refundId}:`, error);
      throw error;
    }
  }

  async capturePayment(paymentId: string, amount: number,currency: string = "INR") {
    try {
      const capture = await this.razorpay.payments.capture(paymentId, amount, currency);
      return capture;
    } catch (error) {
      this.logger.error(`Failed to capture payment ${paymentId}:`, error);
      throw error;
    }
  }
}
