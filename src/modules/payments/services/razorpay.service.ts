// razorpay.service.ts
import { Injectable, Logger } from '@nestjs/common';
import Razorpay from 'razorpay';
import crypto from 'crypto';

@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);
  private razorpay: Razorpay;

  constructor() {
    this.razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_KUZJo0DpTAVVhQ',
      key_secret: process.env.RAZORPAY_KEY_SECRET || 'Qzp1upRRCpfwgpkld2eKrVLh',
    });
  }

  async createOrder(amount: number, currency: string = 'INR', receipt?: string) {
    try {
      const options = {
        amount: amount * 100, // Razorpay expects amount in paise
        currency,
        receipt: receipt || `receipt_${Date.now()}`,
        payment_capture: 1, // Auto capture
      };

      const order = await this.razorpay.orders.create(options);
      
      this.logger.log(`Order created: ${order.id} for amount: ${amount}`);
      return order;
    } catch (error) {
      this.logger.error('Error creating Razorpay order:', error);
      throw error;
    }
  }

  async verifyPaymentSignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): Promise<boolean> {
    try {
      const body = orderId + '|' + paymentId;
      const expectedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || 'Qzp1upRRCpfwgpkld2eKrVLh')
        .update(body.toString())
        .digest('hex');

      return expectedSignature === signature;
    } catch (error) {
      this.logger.error('Error verifying payment signature:', error);
      return false;
    }
  }

  async fetchPayment(paymentId: string) {
    try {
      const payment = await this.razorpay.payments.fetch(paymentId);
      return payment;
    } catch (error) {
      this.logger.error('Error fetching payment:', error);
      throw error;
    }
  }

async refundPayment(paymentId: string, amount?: number) {
  try {
    const options: any = {};
    if (amount) {
      options.amount = amount * 100; // paise
    }

    const refund = await this.razorpay.payments.refund(paymentId, options);
    return refund;
  } catch (error) {
    this.logger.error('Error creating refund:', error);
    throw error;
  }
}

}