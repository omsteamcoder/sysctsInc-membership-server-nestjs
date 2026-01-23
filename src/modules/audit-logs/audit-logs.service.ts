import { Injectable, Logger } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";

@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
  ) {}

  async create(data: {
    admin_id: number;
    action: string;
    target_user_id?: number;
    details?: any;
    ip_address?: string;
    user_agent?: string;
  }) {
    const query = `
      INSERT INTO audit_logs (
  admin_id,
  action,
  target_user_id,
  details,
  ip_address,
  user_agent,
  created_at
)
VALUES ($1, $2, $3, $4, $5, $6, NOW())

    `;

    const result = await this.db.query(query, [
      data.admin_id,
      data.action,
      data.target_user_id || null,
      data.details ? JSON.stringify(data.details) : "{}",
      data.ip_address || null,
      data.user_agent || null,
    ]);

    // Invalidate cache
    await this.cache.delPattern("audit-logs:*");

    this.logger.log(
      `Audit log created: ${data.action} by admin ${data.admin_id}`,
    );
    return result.rows[0];
  }

  async logAdminAction(
    adminId: number,
    action: string,
    targetUserId?: number,
    details?: any,
  ) {
    return this.create({
      admin_id: adminId,
      action,
      target_user_id: targetUserId,
      details: details || {},
    });
  }

  async findAll(filters: any = {}) {
    const {
      adminId,
      targetUserId,
      action,
      startDate,
      endDate,
      page = 1,
      limit = 50,
    } = filters;
    const offset = (page - 1) * limit;

    // 1. Build the dynamic WHERE clauses
    let filterClauses = "";
    const params: any[] = [];
    let paramCount = 1;

    if (adminId) {
      filterClauses += ` AND al.admin_id = $${paramCount++}`;
      params.push(adminId);
    }
    if (targetUserId) {
      filterClauses += ` AND al.target_user_id = $${paramCount++}`;
      params.push(targetUserId);
    }
    if (action) {
      filterClauses += ` AND al.action = $${paramCount++}`;
      params.push(action);
    }
    if (startDate) {
      filterClauses += ` AND al.created_at >= $${paramCount++}`;
      params.push(startDate);
    }
    if (endDate) {
      filterClauses += ` AND al.created_at <= $${paramCount++}`;
      params.push(endDate);
    }

    // 2. Define the base FROM/JOIN part to use for both queries
    const fromJoinClause = `
    FROM audit_logs al
    LEFT JOIN users a ON al.admin_id = a.id
    LEFT JOIN users u ON al.target_user_id = u.id
    WHERE 1=1 ${filterClauses}
  `;

    try {
      // 3. Get total count - Much safer than .replace()
      const countResult = await this.db.query(
        `SELECT COUNT(*) as total ${fromJoinClause}`,
        params,
      );
      const total = parseInt(countResult.rows[0].total, 10);

      // 4. Get paginated data
      const dataParams = [...params, limit, offset];
      const dataQuery = `
      SELECT al.*, a.name as admin_name, a.email as admin_email, 
             u.name as target_user_name, u.email as target_user_email
      ${fromJoinClause}
      ORDER BY al.created_at DESC
      LIMIT $${paramCount++} OFFSET $${paramCount++}
    `;

      const result = await this.db.query(dataQuery, dataParams);

      return {
        logs: result.rows,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      };
    } catch (error) {
      this.logger.error(`Failed to fetch audit logs: ${error}`);
      throw error; // Let NestJS handle the 500 properly with the real error message
    }
  }

  async findByAdmin(adminId: number, page = 1, limit = 50) {
    return this.findAll({ adminId, page, limit });
  }

  async findByTargetUser(targetUserId: number, page = 1, limit = 50) {
    return this.findAll({ targetUserId, page, limit });
  }

  async getRecentActions(days = 7) {
    const cacheKey = `audit-logs:recent:${days}`;

    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    const date = new Date();
    date.setDate(date.getDate() - days);

    const result = await this.db.query(
      `SELECT al.*, a.name as admin_name, a.email as admin_email
       FROM audit_logs al
       LEFT JOIN users a ON al.admin_id = a.id
       WHERE al.created_at >= $1
       ORDER BY al.created_at DESC
       LIMIT 100`,
      [date],
    );

    await this.cache.set(cacheKey, result.rows, 300);
    return result.rows;
  }

  async getActionStats(days = 30) {
    const date = new Date();
    date.setDate(date.getDate() - days);

    const query = `
      SELECT 
        DATE_TRUNC('day', created_at) as date,
        COUNT(*) as count
      FROM audit_logs
      WHERE created_at >= $1
      GROUP BY DATE_TRUNC('day', created_at)
      ORDER BY date DESC
    `;

    const result = await this.db.query(query, [date]);
    return result.rows;
  }

  async getMostActiveAdmins(days = 30) {
    const date = new Date();
    date.setDate(date.getDate() - days);

    const query = `
      SELECT 
        a.id as admin_id,
        a.name as admin_name,
        a.email as admin_email,
        COUNT(al.id) as action_count
      FROM audit_logs al
      LEFT JOIN users a ON al.admin_id = a.id
      WHERE al.created_at >= $1
      GROUP BY a.id, a.name, a.email
      ORDER BY action_count DESC
      LIMIT 10
    `;

    const result = await this.db.query(query, [date]);
    return result.rows;
  }

  async logUserAction(
    adminId: number,
    action: string,
    targetUserId: number,
    details?: any,
  ) {
    return this.create({
      admin_id: adminId,
      action: `USER_${action}`,
      target_user_id: targetUserId,
      details: details || {},
    });
  }

  async logplanAction(
    adminId: number,
    action: string,
    planId?: number,
    details?: any,
  ) {
    return this.create({
      admin_id: adminId,
      action: `plan_${action}`,
      details: {
        plan_id: planId,
        ...(details || {}),
      },
    });
  }

  async logPaymentAction(
    adminId: number,
    action: string,
    paymentId?: number,
    details?: any,
  ) {
    return this.create({
      admin_id: adminId,
      action: `PAYMENT_${action}`,
      details: {
        payment_id: paymentId,
        ...(details || {}),
      },
    });
  }

  async logTicketAction(
    adminId: number,
    action: string,
    ticketId?: number,
    details?: any,
  ) {
    return this.create({
      admin_id: adminId,
      action: `TICKET_${action}`,
      details: {
        ticket_id: ticketId,
        ...(details || {}),
      },
    });
  }

  async logRoleAction(
    adminId: number,
    action: string,
    roleId?: number,
    details?: any,
  ) {
    return this.create({
      admin_id: adminId,
      action: `ROLE_${action}`,
      details: {
        role_id: roleId,
        ...(details || {}),
      },
    });
  }

  async cleanupOldLogs(daysToKeep = 90) {
    const date = new Date();
    date.setDate(date.getDate() - daysToKeep);

    const result = await this.db.query(
      "DELETE FROM audit_logs WHERE created_at < $1 RETURNING COUNT(*) as deleted_count",
      [date],
    );

    const deletedCount = parseInt(result.rows[0].deleted_count, 10);
    this.logger.log(
      `Cleaned up ${deletedCount} audit logs older than ${daysToKeep} days`,
    );

    // Invalidate all audit log caches
    await this.cache.delPattern("audit-logs:*");

    return { deleted_count: deletedCount };
  }
}
