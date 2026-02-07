import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";
import { RazorpayService } from "./services/razorpay.service";
import { AuditLogsService } from "modules/audit-logs/audit-logs.service";
import PDFDocument from "pdfkit";
import * as fs from "fs";
import * as path from "path";

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly uploadsPath = path.join(
    process.cwd(),
    "uploads",
    "invoices",
  );

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
    private readonly razorpayService: RazorpayService,
    private readonly auditLogsService: AuditLogsService,
  ) {
    if (!fs.existsSync(this.uploadsPath)) {
      fs.mkdirSync(this.uploadsPath, { recursive: true });
    }
  }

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
      "SELECT id FROM users WHERE id = $1",
      [data.user_id],
    );
    if (userCheck.rows.length === 0) {
      throw new NotFoundException(`User with ID ${data.user_id} not found`);
    }

    // Validate plan exists
    const planCheck = await this.db.query(
      "SELECT id, is_active FROM plans WHERE id = $1",
      [data.plan_id],
    );
    if (planCheck.rows.length === 0) {
      throw new NotFoundException(`plan with ID ${data.plan_id} not found`);
    }

    if (!planCheck.rows[0].is_active) {
      throw new BadRequestException("Cannot create payment for inactive plan");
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
      data.status || "PENDING",
      data.invoice_link || null,
    ]);

    // Invalidate cache
    await Promise.all([
      this.cache.del(`payments:user:${data.user_id}`),
      this.cache.del("payments:all"),
      this.cache.del(`user:${data.user_id}:payments`),
    ]);

    this.logger.log(
      `Payment created for user ${data.user_id}, amount: ${result.rows[0].amount}`,
    );
    return result.rows[0];
  }
  async createRazorpayOrder(data: {
    user_id: number;
    plan_id: number;
    amount: number;
  }) {
    // Validate plan exists and is active
    const planCheck = await this.db.query(
      "SELECT * FROM plans WHERE id = $1 AND is_active = true",
      [data.plan_id],
    );

    if (planCheck.rows.length === 0) {
      throw new BadRequestException("Plan not found or inactive");
    }

    // Check if user already has an active plan
    const activePlanCheck = await this.db.query(
      `SELECT up.*, p.name as plan_name 
       FROM user_plans up
       JOIN plans p ON up.plan_id = p.id
       WHERE up.user_id = $1 
       AND up.is_active = true 
       AND up.end_date > NOW()
       AND up.extended_by_admin = false`,
      [data.user_id],
    );

    if (activePlanCheck.rows.length > 0) {
      const plan = activePlanCheck.rows[0];
      const endDate = new Date(plan.end_date);
      const formattedDate = endDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });

      throw new BadRequestException(
        `You already have an active "${plan.plan_name}" plan that expires on ${formattedDate}. Please wait until your current plan expires before purchasing a new one.`,
      );
    }

    // Get user details for prefill
    const userQuery = await this.db.query(
      `SELECT 
  u.name,
  u.email,
  u.mobile,
  COALESCE(u.whatsapp_number, u.mobile) AS contact
FROM users u
WHERE u.id = $1`,
      [data.user_id],
    );

    if (userQuery.rows.length === 0) {
      throw new NotFoundException("User not found");
    }

    const user = userQuery.rows[0];

    // Check if mobile number exists
    if (!user.mobile && !user.contact) {
      throw new BadRequestException(
        "Mobile number is required for payment. Please update your profile.",
      );
    }

    // Create Razorpay order
    const order = await this.razorpayService.createOrder(
      data.amount * 100, // Convert to paise
      "INR",
      `pkg_${data.plan_id}_usr_${data.user_id}_${Date.now()}`,
    );

    // Create pending payment record
    const paymentQuery = `
      INSERT INTO payments (
        user_id, plan_id, amount, payment_method, 
        status, razorpay_order_id, service_type, created_at, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
      RETURNING *
    `;

    const payment = await this.db.query(paymentQuery, [
      data.user_id,
      data.plan_id,
      data.amount,
      "RAZORPAY",
      "PENDING",
      order.id,
      "MEMBERSHIP",
    ]);

    // Create audit log
    await this.auditLogsService.create({
      admin_id: data.user_id,
      target_user_id: data.user_id,
      action: "CREATE_PAYMENT_ORDER",
      details: {
        payment_id: payment.rows[0].id,
        plan_id: data.plan_id,
        amount: data.amount,
        razorpay_order_id: order.id,
      },
      ip_address: "system",
      user_agent: "system",
    });

    return {
      payment: payment.rows[0],
      razorpay_order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        key: process.env.RAZORPAY_KEY_ID,
        name: process.env.CLIENT_NAME || "Your Company Name",
        description: `Payment for plan: ${planCheck.rows[0].name}`,
        image: process.env.LOGO_URL || "https://your-logo-url.com/logo.png",
        prefill: {
          name: user.name || "",
          email: user.email || "",
          contact: user.contact || user.mobile || "",
        },
        notes: {
          plan_id: data.plan_id.toString(),
          user_id: data.user_id.toString(),
          payment_id: payment.rows[0].id.toString(),
        },
        theme: {
          color: "#4F46E5",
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
      data.razorpay_signature,
    );

    if (!isValid) {
      throw new BadRequestException("Invalid payment signature");
    }

    // Fetch payment details from Razorpay
    const razorpayPayment = await this.razorpayService.fetchPayment(
      data.razorpay_payment_id,
    );

    // Get payment record
    const paymentQuery = await this.db.query(
      "SELECT * FROM payments WHERE razorpay_order_id = $1",
      [data.razorpay_order_id],
    );

    if (paymentQuery.rows.length === 0) {
      throw new NotFoundException("Payment not found");
    }

    const payment = paymentQuery.rows[0];

    // Double-check for active plan to prevent duplicate activation
    const activePlanCheck = await this.db.query(
      `SELECT * FROM user_plans 
       WHERE user_id = $1 AND is_active = true AND end_date > NOW()`,
      [payment.user_id],
    );

    let invoiceUrl: string | null = null;

    let paymentStatus =
      razorpayPayment.status === "captured" ? "COMPLETED" : "FAILED";

    if (razorpayPayment.status === "captured") {
      // Generate invoice
      invoiceUrl = await this.generateInvoice(payment.id, razorpayPayment);

      if (activePlanCheck.rows.length === 0) {
        // Only activate plan if user doesn't have an active plan
        await this.activateUserPlan(payment);
      } else {
        // User already has active plan, mark as duplicate
        paymentStatus = "DUPLICATE";
        this.logger.warn(
          `User ${payment.user_id} already has active plan, marking as duplicate`,
        );
      }
    }

    // Update payment status and invoice link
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
      paymentStatus,
      invoiceUrl,
      data.razorpay_payment_id,
      payment.id,
    ]);

    // Create audit log
    await this.auditLogsService.create({
      admin_id: payment.user_id,
      target_user_id: payment.user_id,
      action:
        paymentStatus === "COMPLETED" ? "PAYMENT_COMPLETED" : "PAYMENT_FAILED",
      details: {
        payment_id: payment.id,
        plan_id: payment.plan_id,
        amount: payment.amount,
        razorpay_payment_id: data.razorpay_payment_id,
        status: paymentStatus,
        invoice_generated: !!invoiceUrl,
      },
      ip_address: "system",
      user_agent: "system",
    });

    // Invalidate cache
    await this.invalidateCache(payment.user_id, payment.id);

    return updatedPayment.rows[0];
  }

  private async invalidateCache(userId: number, paymentId: number) {
    await Promise.all([
      this.cache.del(`payment:${paymentId}`),
      this.cache.del(`payments:user:${userId}`),
      this.cache.del(`user:${userId}:payment-history`),
      this.cache.del(`user:${userId}:profile`),
      this.cache.del("payments:all"),
    ]);
  }

  private async activateUserPlan(payment: any) {
    // Get plan validity
    const planQuery = await this.db.query(
      "SELECT validity_months FROM plans WHERE id = $1",
      [payment.plan_id],
    );

    if (planQuery.rows.length === 0) {
      throw new NotFoundException("Plan not found");
    }

    const validityMonths = planQuery.rows[0].validity_months;
    const startDate = new Date();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + validityMonths);

    // Deactivate any existing active plans
    await this.db.query(
      "UPDATE user_plans SET is_active = false WHERE user_id = $1 AND is_active = true",
      [payment.user_id],
    );

    // Create new user plan
    const userPlanQuery = `
      INSERT INTO user_plans (
        user_id, plan_id, service_type,
        start_date, end_date, is_active,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, NOW())
      RETURNING *
    `;

    await this.db.query(userPlanQuery, [
      payment.user_id,
      payment.plan_id,
      "MEMBERSHIP",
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
      [payment.plan_id, endDate, payment.user_id],
    );

    this.logger.log(
      `Plan activated for user ${payment.user_id}, plan ${payment.plan_id}`,
    );
  }
  private async generateInvoice(
    paymentId: number,
    razorpayPayment: any,
  ): Promise<string | null> {
    try {
      const query = `
      SELECT 
        p.*,
        u.name AS user_name,
        u.email AS user_email,
        u.mobile AS user_mobile,
        u.pan_number AS pan_number,
        u.whatsapp_number AS whatsapp_number,
        pl.name AS plan_name,
        pl.type AS plan_type
      FROM payments p
      JOIN users u ON p.user_id = u.id
      JOIN plans pl ON p.plan_id = pl.id
      WHERE p.id = $1
    `;

      const result = await this.db.query(query, [paymentId]);
      if (result.rows.length === 0)
        throw new NotFoundException("Payment not found");

      const payment = result.rows[0];
      const invoiceNumber = `INV-${paymentId.toString().padStart(6, "0")}`;
      const fileName = `${invoiceNumber}.pdf`;
      const filePath = path.join(this.uploadsPath, fileName);

      const doc = new PDFDocument({ margin: 50, size: "A4" });
      const writeStream = fs.createWriteStream(filePath);
      doc.pipe(writeStream);

      // --- HEADER SECTION ---
      doc
        .fillColor("#444444")
        .fontSize(20)
        .text(process.env.CLIENT_NAME || "Subha Yathra Services", {
          align: "left",
        });
      doc
        .fontSize(10)
        .fillColor("#000000")
        .text("Office: No 1 Second Floor, Agaram Main Road,", { align: "left" })
        .text("Ambedkar Nagar, Selaiyur, Chennai 600073, Tamilnadu, India.")
        .text("Support: +91 9840269769 | Email: sysctsinc@gmail.com")
        .moveDown();

      // Horizontal line separator
      doc
        .strokeColor("#aaaaaa")
        .lineWidth(1)
        .moveTo(50, 135)
        .lineTo(550, 135)
        .stroke();

      // --- INVOICE INFO & BILL TO ---
      const topMetadata = 150;
      doc
        .fontSize(14)
        .font("Helvetica-Bold")
        .text("TAX INVOICE", 50, topMetadata);

      doc
        .fontSize(10)
        .font("Helvetica-Bold")
        .text("Bill To:", 50, topMetadata + 25);
      doc.font("Helvetica").text(payment.user_name, 50, topMetadata + 40);
      doc.text(payment.user_email, 50, topMetadata + 52);
      doc.text(
        `Ph: ${payment.user_mobile || payment.whatsapp_number || "N/A"}`,
        50,
        topMetadata + 64,
      );
      if (payment.pan_number)
        doc.text(`PAN: ${payment.pan_number}`, 50, topMetadata + 76);

      doc
        .font("Helvetica-Bold")
        .text("Invoice Details:", 350, topMetadata + 25);
      doc
        .font("Helvetica")
        .text(`Invoice No: ${invoiceNumber}`, 350, topMetadata + 40);
      doc.text(
        `Date: ${new Date().toLocaleDateString("en-IN")}`,
        350,
        topMetadata + 52,
      );
      doc.text(`Payment ID: ${razorpayPayment.id}`, 350, topMetadata + 64);
      doc.moveDown(4);

      // --- ITEM TABLE ---
      const tableTop = 260;
      doc.font("Helvetica-Bold");
      this.generateTableRow(
        doc,
        tableTop,
        "Description",
        "Type",
        "Unit Price",
        "Total",
      );
      this.generateHr(doc, tableTop + 15);

      doc.font("Helvetica");
      const amount = parseFloat(payment.amount);
      // Assuming amount is GST inclusive (common in B2C)
      this.generateTableRow(
        doc,
        tableTop + 25,
        payment.plan_name,
        payment.plan_type,
        `₹${amount.toFixed(2)}`,
        `₹${amount.toFixed(2)}`,
      );

      // --- SUMMARY SECTION ---
      const summaryTop = tableTop + 60;
      this.generateHr(doc, summaryTop);

      doc.font("Helvetica-Bold");
      doc.text("Total Amount (Net):", 350, summaryTop + 15);
      doc.text(`₹${amount.toFixed(2)}`, 480, summaryTop + 15, {
        align: "right",
      });

      // --- FOOTER & T&C ---
      doc.moveDown(6);
      doc.fontSize(9).font("Helvetica-Bold").text("Terms & Conditions:");
      doc
        .font("Helvetica")
        .fontSize(8)
        .text(
          "1. This is a computer-generated invoice and requires no physical signature.",
        )
        .text(
          "2. Payments are subject to the terms agreed upon during the subscription process.",
        )
        .text(
          "3. For support or disputes, please contact the support number mentioned above.",
        );

      doc.moveDown(2);
      doc
        .fontSize(10)
        .font("Helvetica-Bold")
        .fillColor("#2b5a91")
        .text("Thank you for choosing Subha Yathra Services!", {
          align: "center",
        });

      doc.end();

      await new Promise<void>((resolve) =>
        writeStream.on("finish", () => resolve()),
      );
      return `/uploads/invoices/${fileName}`;
    } catch (error) {
      this.logger.error("Failed to generate invoice:", error);
      return null;
    }
  }

  // Helper methods for table styling
  private generateTableRow(
    doc: any,
    y: number,
    desc: string,
    type: string,
    unit: string,
    total: string,
  ) {
    doc
      .fontSize(10)
      .text(desc, 50, y)
      .text(type, 200, y)
      .text(unit, 350, y, { width: 90, align: "right" })
      .text(total, 480, y, { align: "right" });
  }

  private generateHr(doc: any, y: number) {
    doc
      .strokeColor("#eeeeee")
      .lineWidth(1)
      .moveTo(50, y)
      .lineTo(550, y)
      .stroke();
  }
  async refundPayment(paymentId: number, adminId: number) {
    const payment = await this.findOne(paymentId);

    if (payment.status !== "COMPLETED") {
      throw new BadRequestException("Only completed payments can be refunded");
    }

    if (!payment.razorpay_payment_id) {
      throw new BadRequestException("Razorpay payment ID not found");
    }

    // Process refund
    const refund = await this.razorpayService.refundPayment(
      payment.razorpay_payment_id,
    );

    // Update payment status
    const updatedPayment = await this.updateStatus(paymentId, "REFUNDED");

    // Update user plan if active
    await this.db.query(
      `UPDATE user_plans 
       SET is_active = false 
       WHERE user_id = $1 
       AND plan_id = $2 
       AND is_active = true`,
      [payment.user_id, payment.plan_id],
    );

    // Create audit log for refund
    await this.auditLogsService.create({
      admin_id: adminId,
      target_user_id: payment.user_id,
      action: "PAYMENT_REFUNDED",
      details: {
        payment_id: paymentId,
        amount: payment.amount,
        razorpay_refund_id: refund.id,
      },
      ip_address: "system",
      user_agent: "system",
    });

    return {
      ...updatedPayment,
      refund_details: refund,
    };
  }
  async findAll(
    userId?: number,
    filters?: {
      status?: string;
      startDate?: Date;
      endDate?: Date;
    },
  ) {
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

      query += " ORDER BY p.created_at DESC";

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

    query += " ORDER BY p.created_at DESC";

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

  async update(
    id: number,
    data: {
      user_id?: number;
      plan_id?: number;
      amount?: number;
      payment_method?: string;
      status?: string;
      invoice_link?: string;
    },
  ) {
    const payment = await this.findOne(id);

    // If updating user_id, validate user exists
    if (data.user_id && data.user_id !== payment.user_id) {
      const userCheck = await this.db.query(
        "SELECT id FROM users WHERE id = $1",
        [data.user_id],
      );
      if (userCheck.rows.length === 0) {
        throw new NotFoundException(`User with ID ${data.user_id} not found`);
      }
    }

    // If updating plan_id, validate plan exists
    if (data.plan_id && data.plan_id !== payment.plan_id) {
      const planCheck = await this.db.query(
        "SELECT id FROM plans WHERE id = $1",
        [data.plan_id],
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
      const validStatuses = ["PENDING", "COMPLETED", "FAILED", "REFUNDED"];
      if (!validStatuses.includes(data.status)) {
        throw new BadRequestException(
          `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
        );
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
      throw new BadRequestException("No fields to update");
    }

    updates.push("updated_at = NOW()");

    const query = `
      UPDATE payments 
      SET ${updates.join(", ")}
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
      this.cache.del("payments:all"),
    ]);

    this.logger.log(`Payment ${id} updated, status: ${result.rows[0].status}`);
    return result.rows[0];
  }

  async updateStatus(id: number, status: string) {
    const validStatuses = ["PENDING", "COMPLETED", "FAILED", "REFUNDED"];
    if (!validStatuses.includes(status)) {
      throw new BadRequestException(
        `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
      );
    }

    const result = await this.db.query(
      `UPDATE payments 
       SET status = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [status, id],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(`Payment with ID ${id} not found`);
    }

    // Invalidate cache
    await Promise.all([
      this.cache.del(`payment:${id}`),
      this.cache.del(`payments:user:${result.rows[0].user_id}`),
      this.cache.del("payments:all"),
    ]);

    this.logger.log(`Payment ${id} status updated to: ${status}`);
    return result.rows[0];
  }

  async getByUserId(
    userId: number,
    filters?: {
      status?: string;
      startDate?: Date;
      endDate?: Date;
    },
  ) {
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
