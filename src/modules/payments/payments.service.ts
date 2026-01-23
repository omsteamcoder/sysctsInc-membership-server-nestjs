import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PostgresService } from '../../db/postgres.service';
import { RedisCacheService } from '../../common/redis-cache.service';
import { RazorpayService } from './services/razorpay.service';
import { AuditLogsService } from 'modules/audit-logs/audit-logs.service';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
        private readonly razorpayService: RazorpayService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  
  async create(data: {
    user_id: number;
    plan_id: number;
    amount: number;
    payment_method: string;
    invoice_link?: string;
    status?: string;
  }) {
    // Validate user exists
    const userCheck = await this.db.query(
      'SELECT id FROM users WHERE id = $1',
      [data.user_id]
    );
    if (userCheck.rows.length === 0) {
      throw new NotFoundException(`User with ID ${data.user_id} not found`);
    }

    // Validate plan exists
    const planCheck = await this.db.query(
      'SELECT id, is_active FROM plans WHERE id = $1',
      [data.plan_id]
    );
    if (planCheck.rows.length === 0) {
      throw new NotFoundException(`plan with ID ${data.plan_id} not found`);
    }

    if (!planCheck.rows[0].is_active) {
      throw new BadRequestException('Cannot create payment for inactive plan');
    }

    const query = `
      INSERT INTO payments (
        user_id, plan_id, amount, payment_method, 
        status, invoice_link, created_at, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
      RETURNING *
    `;

    const result = await this.db.query(query, [
      data.user_id,
      data.plan_id,
      data.amount,
      data.payment_method,
      data.status || 'PENDING',
      data.invoice_link || null,
    ]);

    // Invalidate cache
    await Promise.all([
      this.cache.del(`payments:user:${data.user_id}`),
      this.cache.del('payments:all'),
      this.cache.del(`user:${data.user_id}:payments`),
    ]);

    this.logger.log(`Payment created for user ${data.user_id}, amount: ${result.rows[0].amount}`);
    return result.rows[0];
  }
async createRazorpayOrder(data: {
    user_id: number;
    plan_id: number;
    amount: number;
  }) {
    // Validate plan exists and is active
    const planCheck = await this.db.query(
      'SELECT * FROM plans WHERE id = $1 AND is_active = true',
      [data.plan_id]
    );
    
    if (planCheck.rows.length === 0) {
      throw new BadRequestException('plan not found or inactive');
    }

    // Check if user already has an active plan
    const activeplanCheck = await this.db.query(
      `SELECT up.*, p.name as plan_name 
       FROM user_plans up
       JOIN plans p ON up.plan_id = p.id
       WHERE up.user_id = $1 AND up.is_active = true 
       AND up.end_date > NOW()`,
      [data.user_id]
    );

    if (activeplanCheck.rows.length > 0) {
      throw new BadRequestException('User already has an active plan');
    }

    // Create Razorpay order
    const order = await this.razorpayService.createOrder(
      data.amount,
      'INR',
      `pkg_${data.plan_id}_usr_${data.user_id}`
    );

    // Create pending payment record
    const paymentQuery = `
      INSERT INTO payments (
        user_id, plan_id, amount, payment_method, 
        status, razorpay_order_id, created_at, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
      RETURNING *
    `;

    const payment = await this.db.query(paymentQuery, [
      data.user_id,
      data.plan_id,
      data.amount,
      'RAZORPAY',
      'PENDING',
      order.id,
    ]);

    // Create audit log
    await this.auditLogsService.create({
      admin_id: data.user_id, // User initiating the payment
      target_user_id: data.user_id,
      action: 'CREATE_PAYMENT_ORDER',
      details: {
        payment_id: payment.rows[0].id,
        plan_id: data.plan_id,
        amount: data.amount,
        razorpay_order_id: order.id,
      },
      ip_address: 'system', // Will be replaced with actual IP from request
      user_agent: 'system', // Will be replaced with actual user agent
    });

    return {
      payment: payment.rows[0],
      razorpay_order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        key: process.env.RAZORPAY_KEY_ID || 'rzp_test_KUZJo0DpTAVVhQ',
        name: 'Your Company Name',
        description: `Payment for plan: ${planCheck.rows[0].name}`,
        image: 'https://your-logo-url.com/logo.png',
        prefill: {
          name: 'User Name', // You should fetch this from users table
          email: 'user@email.com', // Fetch from users table
          contact: '9999999999', // Fetch from users table
        },
        notes: {
          plan_id: data.plan_id.toString(),
          user_id: data.user_id.toString(),
          payment_id: payment.rows[0].id.toString(),
        },
        theme: {
          color: '#4F46E5',
        },
      },
    };
  }

  async verifyAndProcessPayment(data: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) {
    // Verify payment signature
    const isValid = await this.razorpayService.verifyPaymentSignature(
      data.razorpay_order_id,
      data.razorpay_payment_id,
      data.razorpay_signature
    );

    if (!isValid) {
      throw new BadRequestException('Invalid payment signature');
    }

    // Fetch payment details
    const paymentDetails = await this.razorpayService.fetchPayment(
      data.razorpay_payment_id
    );

    // Get payment record
    const paymentQuery = await this.db.query(
      'SELECT * FROM payments WHERE razorpay_order_id = $1',
      [data.razorpay_order_id]
    );

    if (paymentQuery.rows.length === 0) {
      throw new NotFoundException('Payment not found');
    }

    const payment = paymentQuery.rows[0];

    // Update payment status
    const updatePaymentQuery = `
      UPDATE payments 
      SET 
        status = $1,
        invoice_link = $2,
        razorpay_payment_id = $3,
        updated_at = NOW()
      WHERE id = $4
      RETURNING *
    `;

    const updatedPayment = await this.db.query(updatePaymentQuery, [
      paymentDetails.status === 'captured' ? 'COMPLETED' : 'FAILED',
      paymentDetails.invoice_id || null,
      data.razorpay_payment_id,
      payment.id,
    ]);

    // If payment is successful, create user plan
    if (paymentDetails.status === 'captured') {
      // Get plan validity
      const planQuery = await this.db.query(
        'SELECT validity_months FROM plans WHERE id = $1',
        [payment.plan_id]
      );

      if (planQuery.rows.length > 0) {
        const validityMonths = planQuery.rows[0].validity_months;
        const startDate = new Date();
        const endDate = new Date();
        endDate.setMonth(endDate.getMonth() + validityMonths);

        // Deactivate any existing active plans
        await this.db.query(
          'UPDATE user_plans SET is_active = false WHERE user_id = $1 AND is_active = true',
          [payment.user_id]
        );

        // Create new user plan
        const userplanQuery = `
          INSERT INTO user_plans (
            user_id, plan_id, service_type,
            start_date, end_date, is_active,
            created_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, NOW())
          RETURNING *
        `;

        await this.db.query(userplanQuery, [
          payment.user_id,
          payment.plan_id,
          'MEMBERSHIP',
          startDate,
          endDate,
          true,
        ]);

        // Update profile plan_id and validity
        await this.db.query(
          `UPDATE profile 
           SET plan_id = $1, 
               plan_validity = $2,
               updated_at = NOW()
           WHERE user_id = $3`,
          [payment.plan_id, endDate, payment.user_id]
        );
      }

      // Create audit log for successful payment
      await this.auditLogsService.create({
        admin_id: payment.user_id,
        target_user_id: payment.user_id,
        action: 'PAYMENT_COMPLETED',
        details: {
          payment_id: payment.id,
          plan_id: payment.plan_id,
          amount: payment.amount,
          razorpay_payment_id: data.razorpay_payment_id,
        },
        ip_address: 'system',
        user_agent: 'system',
      });
    } else {
      // Create audit log for failed payment
      await this.auditLogsService.create({
        admin_id: payment.user_id,
        target_user_id: payment.user_id,
        action: 'PAYMENT_FAILED',
        details: {
          payment_id: payment.id,
          razorpay_payment_id: data.razorpay_payment_id,
          status: paymentDetails.status,
        },
        ip_address: 'system',
        user_agent: 'system',
      });
    }

    // Invalidate cache
    await Promise.all([
      this.cache.del(`payments:user:${payment.user_id}`),
      this.cache.del('payments:all'),
      this.cache.del(`user:${payment.user_id}:payment-history`),
      this.cache.del(`user:${payment.user_id}:profile`),
    ]);

    return updatedPayment.rows[0];
  }

  async refundPayment(paymentId: number, adminId: number) {
    const payment = await this.findOne(paymentId);

    if (payment.status !== 'COMPLETED') {
      throw new BadRequestException('Only completed payments can be refunded');
    }

    if (!payment.razorpay_payment_id) {
      throw new BadRequestException('Razorpay payment ID not found');
    }

    // Process refund
    const refund = await this.razorpayService.refundPayment(
      payment.razorpay_payment_id
    );

    // Update payment status
    const updatedPayment = await this.updateStatus(paymentId, 'REFUNDED');

    // Update user plan if active
    await this.db.query(
      `UPDATE user_plans 
       SET is_active = false 
       WHERE user_id = $1 
       AND plan_id = $2 
       AND is_active = true`,
      [payment.user_id, payment.plan_id]
    );

    // Create audit log for refund
    await this.auditLogsService.create({
      admin_id: adminId,
      target_user_id: payment.user_id,
      action: 'PAYMENT_REFUNDED',
      details: {
        payment_id: paymentId,
        amount: payment.amount,
        razorpay_refund_id: refund.id,
      },
      ip_address: 'system',
      user_agent: 'system',
    });

    return {
      ...updatedPayment,
      refund_details: refund,
    };
  }
  async findAll(userId?: number, filters?: {
    status?: string;
    startDate?: Date;
    endDate?: Date;
  }) {
    if (userId) {
      const cacheKey = `payments:user:${userId}:${JSON.stringify(filters || {})}`;
      const cached = await this.cache.get(cacheKey);
      if (cached) {
        this.logger.debug(`Cache HIT for ${cacheKey}`);
        return cached;
      }

      let query = `
        SELECT p.*, 
               u.name as user_name, u.email as user_email,
               pk.name as plan_name, pk.type as plan_type
        FROM payments p
        LEFT JOIN users u ON p.user_id = u.id
        LEFT JOIN plans pk ON p.plan_id = pk.id
        WHERE p.user_id = $1
      `;
      
      const params: any[] = [userId];
      let paramCount = 2;

      if (filters?.status) {
        query += ` AND p.status = $${paramCount}`;
        params.push(filters.status);
        paramCount++;
      }

      if (filters?.startDate) {
        query += ` AND p.created_at >= $${paramCount}`;
        params.push(filters.startDate);
        paramCount++;
      }

      if (filters?.endDate) {
        query += ` AND p.created_at <= $${paramCount}`;
        params.push(filters.endDate);
        paramCount++;
      }

      query += ' ORDER BY p.created_at DESC';

      const result = await this.db.query(query, params);
      
      await this.cache.set(cacheKey, result.rows, 300);
      return result.rows;
    }

    const cacheKey = `payments:all:${JSON.stringify(filters || {})}`;
    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    let query = `
      SELECT p.*, 
             u.name as user_name, u.email as user_email,
             pk.name as plan_name, pk.type as plan_type
      FROM payments p
      LEFT JOIN users u ON p.user_id = u.id
      LEFT JOIN plans pk ON p.plan_id = pk.id
      WHERE 1=1
    `;
    
    const params: any[] = [];
    let paramCount = 1;

    if (filters?.status) {
      query += ` AND p.status = $${paramCount}`;
      params.push(filters.status);
      paramCount++;
    }

    if (filters?.startDate) {
      query += ` AND p.created_at >= $${paramCount}`;
      params.push(filters.startDate);
      paramCount++;
    }

    if (filters?.endDate) {
      query += ` AND p.created_at <= $${paramCount}`;
      params.push(filters.endDate);
      paramCount++;
    }

    query += ' ORDER BY p.created_at DESC';

    const result = await this.db.query(query, params);
    
    await this.cache.set(cacheKey, result.rows, 300);
    return result.rows;
  }

  async findOne(id: number) {
    const cacheKey = `payment:${id}`;
    
    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    const query = `
      SELECT p.*, 
             u.name as user_name, u.email as user_email,
             pk.name as plan_name, pk.type as plan_type
      FROM payments p
      LEFT JOIN users u ON p.user_id = u.id
      LEFT JOIN plans pk ON p.plan_id = pk.id
      WHERE p.id = $1
    `;

    const result = await this.db.query(query, [id]);

    if (result.rows.length === 0) {
      throw new NotFoundException(`Payment with ID ${id} not found`);
    }

    await this.cache.set(cacheKey, result.rows[0], 300);
    return result.rows[0];
  }

  async update(id: number, data: {
    user_id?: number;
    plan_id?: number;
    amount?: number;
    payment_method?: string;
    status?: string;
    invoice_link?: string;
  }) {
    const payment = await this.findOne(id);

    // If updating user_id, validate user exists
    if (data.user_id && data.user_id !== payment.user_id) {
      const userCheck = await this.db.query(
        'SELECT id FROM users WHERE id = $1',
        [data.user_id]
      );
      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${data.user_id} not found`);
      }
    }

    // If updating plan_id, validate plan exists
    if (data.plan_id && data.plan_id !== payment.plan_id) {
      const planCheck = await this.db.query(
        'SELECT id FROM plans WHERE id = $1',
        [data.plan_id]
      );
      if (planCheck.rows.length === 0) {
        throw new NotFoundException(`plan with ID ${data.plan_id} not found`);
      }
    }

    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (data.user_id !== undefined) {
      updates.push(`user_id = $${paramCount}`);
      values.push(data.user_id);
      paramCount++;
    }

    if (data.plan_id !== undefined) {
      updates.push(`plan_id = $${paramCount}`);
      values.push(data.plan_id);
      paramCount++;
    }

    if (data.amount !== undefined) {
      updates.push(`amount = $${paramCount}`);
      values.push(data.amount);
      paramCount++;
    }

    if (data.payment_method !== undefined) {
      updates.push(`payment_method = $${paramCount}`);
      values.push(data.payment_method);
      paramCount++;
    }

    if (data.status !== undefined) {
      const validStatuses = ['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'];
      if (!validStatuses.includes(data.status)) {
        throw new BadRequestException(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
      }
      updates.push(`status = $${paramCount}`);
      values.push(data.status);
      paramCount++;
    }

    if (data.invoice_link !== undefined) {
      updates.push(`invoice_link = $${paramCount}`);
      values.push(data.invoice_link);
      paramCount++;
    }

    if (updates.length === 0) {
      throw new BadRequestException('No fields to update');
    }

    updates.push('updated_at = NOW()');

    const query = `
      UPDATE payments 
      SET ${updates.join(', ')}
      WHERE id = $${paramCount}
      RETURNING *
    `;
    values.push(id);

    const result = await this.db.query(query, values);

    // Invalidate cache
    await Promise.all([
      this.cache.del(`payment:${id}`),
      this.cache.del(`payments:user:${payment.user_id}`),
      this.cache.del(`payments:user:${result.rows[0].user_id}`),
      this.cache.del('payments:all'),
    ]);

    this.logger.log(`Payment ${id} updated, status: ${result.rows[0].status}`);
    return result.rows[0];
  }

  async updateStatus(id: number, status: string) {
    const validStatuses = ['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'];
    if (!validStatuses.includes(status)) {
      throw new BadRequestException(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
    }

    const result = await this.db.query(
      `UPDATE payments 
       SET status = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [status, id]
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(`Payment with ID ${id} not found`);
    }

    // Invalidate cache
    await Promise.all([
      this.cache.del(`payment:${id}`),
      this.cache.del(`payments:user:${result.rows[0].user_id}`),
      this.cache.del('payments:all'),
    ]);

    this.logger.log(`Payment ${id} status updated to: ${status}`);
    return result.rows[0];
  }

  async getByUserId(userId: number, filters?: {
    status?: string;
    startDate?: Date;
    endDate?: Date;
  }) {
    return this.findAll(userId, filters);
  }

  async getStats() {
    const query = `
      SELECT 
        status,
        COUNT(*) as count,
        SUM(amount) as total_amount
      FROM payments
      GROUP BY status
      ORDER BY status
    `;

    const result = await this.db.query(query);
    return result.rows;
  }

  async getUserPaymentHistory(userId: number) {
    const cacheKey = `user:${userId}:payment-history`;
    
    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    const query = `
      SELECT 
        p.*,
        pk.name as plan_name,
        pk.type as plan_type,
        pk.validity_months
      FROM payments p
      LEFT JOIN plans pk ON p.plan_id = pk.id
      WHERE p.user_id = $1
      ORDER BY p.created_at DESC
    `;

    const result = await this.db.query(query, [userId]);
    
    await this.cache.set(cacheKey, result.rows, 300);
    return result.rows;
  }
}