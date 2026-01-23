import { Injectable, Logger } from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService
  ) {}

  // ---------------- Dashboard Stats (Optimized: SINGLE QUERY) ----------------
  async getDashboardStats() {
    const cacheKey = "dashboard:stats";
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    try {
      const { rows } = await this.db.query(`
      SELECT 
        -- simple counts from available tables
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM blogs) AS blogs,
        (SELECT COUNT(*) FROM profile) AS profiles,
        (SELECT COUNT(*) FROM plans) AS plans,
        (SELECT COUNT(*) FROM payments) AS payments,
        (SELECT COUNT(*) FROM tickets) AS tickets,
        (SELECT COUNT(*) FROM roles) AS roles,
        (SELECT COUNT(*) FROM audit_logs) AS audit_logs,

        -- recent activity stats
        (SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_users,
        (SELECT COUNT(*) FROM payments WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_payments,
        (SELECT COUNT(*) FROM tickets WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_tickets,
        (SELECT COUNT(*) FROM audit_logs WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_audit_logs,

        -- status-based stats
        (SELECT COUNT(*) FROM payments WHERE status = 'COMPLETED') AS completed_payments,
        (SELECT COUNT(*) FROM payments WHERE status = 'PENDING') AS pending_payments,
        (SELECT COUNT(*) FROM tickets WHERE status = 'OPEN') AS open_tickets,
        (SELECT COUNT(*) FROM tickets WHERE status = 'RESOLVED') AS resolved_tickets,

        -- active plans and users with plans
        (SELECT COUNT(*) FROM plans WHERE is_active = true) AS active_plans,
        (SELECT COUNT(DISTINCT user_id) FROM payments WHERE status = 'COMPLETED') AS paid_users,

        -- user login stats
        (SELECT COALESCE(SUM(login_count), 0) FROM users) AS total_logins,
        (SELECT COUNT(*) 
 FROM users 
 WHERE last_login_at >= NOW() - INTERVAL '30 days'
) AS active_login_users
    `);

      const r = rows[0];

      const result = {
        users: parseInt(r.users) || 0,
        blogs: parseInt(r.blogs) || 0,
        profiles: parseInt(r.profiles) || 0,
        plans: parseInt(r.plans) || 0,
        payments: parseInt(r.payments) || 0,
        tickets: parseInt(r.tickets) || 0,
        roles: parseInt(r.roles) || 0,
        auditLogs: parseInt(r.audit_logs) || 0,
        
        recentUsers: parseInt(r.recent_users) || 0,
        recentPayments: parseInt(r.recent_payments) || 0,
        recentTickets: parseInt(r.recent_tickets) || 0,
        recentAuditLogs: parseInt(r.recent_audit_logs) || 0,
        
        completedPayments: parseInt(r.completed_payments) || 0,
        pendingPayments: parseInt(r.pending_payments) || 0,
        openTickets: parseInt(r.open_tickets) || 0,
        resolvedTickets: parseInt(r.resolved_tickets) || 0,
        
        activeplans: parseInt(r.active_plans) || 0,
        paidUsers: parseInt(r.paid_users) || 0,
        totalLogins: parseInt(r.total_logins) || 0,
        activeLoginUsers: parseInt(r.active_login_users) || 0,
        
        lastUpdated: new Date().toISOString(),
      };

      await this.cache.set(cacheKey, result, 60);
      return result;
    } catch (error) {
      this.logger.error("Error fetching dashboard stats:", error);
      throw error;
    }
  }

  // ---------------- Recent Activities ----------------
  async getRecentActivities() {
    const cacheKey = "dashboard:recent-activities";
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    try {
      const { rows } = await this.db.query(`
        (
          SELECT 'blog' as type, title as message, created_at as timestamp, slug as id,
            'bg-blue-100 text-blue-800' as color_class
          FROM blogs ORDER BY created_at DESC LIMIT 5
        )
        UNION ALL
        (
          SELECT 'user' as type,
            CONCAT('New user: ', name) as message,
            created_at as timestamp,
            id::text as id,
            'bg-purple-100 text-purple-800' as color_class
          FROM users ORDER BY created_at DESC LIMIT 5
        )
        UNION ALL
        (
          SELECT 'payment' as type,
            CONCAT('Payment ₹', amount, ' by User #', user_id) as message,
            created_at as timestamp,
            id::text as id,
            CASE 
              WHEN status = 'COMPLETED' THEN 'bg-green-100 text-green-800'
              WHEN status = 'PENDING' THEN 'bg-yellow-100 text-yellow-800'
              ELSE 'bg-red-100 text-red-800'
            END as color_class
          FROM payments ORDER BY created_at DESC LIMIT 5
        )
        UNION ALL
        (
          SELECT 'ticket' as type,
            CONCAT('Ticket: ', subject) as message,
            created_at as timestamp,
            id::text as id,
            CASE 
              WHEN priority = 'HIGH' THEN 'bg-red-100 text-red-800'
              WHEN priority = 'MEDIUM' THEN 'bg-orange-100 text-orange-800'
              ELSE 'bg-blue-100 text-blue-800'
            END as color_class
          FROM tickets ORDER BY created_at DESC LIMIT 5
        )
        UNION ALL
        (
          SELECT 'audit_log' as type,
            CONCAT(action, ' by Admin #', COALESCE(admin_id::text, 'System')) as message,
            created_at as timestamp,
            id::text as id,
            'bg-gray-100 text-gray-800' as color_class
          FROM audit_logs ORDER BY created_at DESC LIMIT 5
        )
        ORDER BY timestamp DESC
        LIMIT 15
      `);

      const result = rows.map((r) => ({
        ...r,
        timeAgo: this.getTimeAgo(r.timestamp),
      }));
      await this.cache.set(cacheKey, result, 60);
      return result;
    } catch (error) {
      this.logger.error("Error fetching recent activities:", error);
      throw error;
    }
  }

  // ---------------- Application Stats (Updated to Payment Stats) ----------------
  async getPaymentsStats() {
    const cacheKey = "dashboard:application-stats";
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    try {
      const { rows } = await this.db.query(`
        SELECT status, COUNT(*) as count,
          COUNT(*) * 100.0 / (SELECT COUNT(*) FROM payments) as percentage
        FROM payments
        GROUP BY status
        ORDER BY count DESC
      `);
      
      const totalQuery = await this.db.query(
        "SELECT COUNT(*) as total FROM payments"
      );
      const recentQuery = await this.db.query(`
        SELECT COUNT(*) as recent
        FROM payments
        WHERE created_at >= NOW() - INTERVAL '7 days'
      `);

      const result = {
        total: parseInt(totalQuery.rows[0].total) || 0,
        recent: parseInt(recentQuery.rows[0].recent) || 0,
        byStatus: rows.map((row) => ({
          status: row.status,
          count: parseInt(row.count) || 0,
          percentage: parseFloat(row.percentage) || 0,
        })),
      };

      await this.cache.set(cacheKey, result, 60);
      return result;
    } catch (error) {
      this.logger.error("Error fetching payment stats:", error);
      throw error;
    }
  }

  // ---------------- Ticket Stats ----------------
  async getTicketStats() {
    const { rows } = await this.db.query(`
      SELECT 
        -- total tickets
        (SELECT COUNT(*) FROM tickets) AS total_tickets,

        -- tickets by status
        (SELECT COUNT(*) FROM tickets WHERE status = 'OPEN') AS open_tickets,
        (SELECT COUNT(*) FROM tickets WHERE status = 'IN_PROGRESS') AS in_progress_tickets,
        (SELECT COUNT(*) FROM tickets WHERE status = 'RESOLVED') AS resolved_tickets,
        (SELECT COUNT(*) FROM tickets WHERE status = 'CLOSED') AS closed_tickets,

        -- tickets by priority
        (SELECT COUNT(*) FROM tickets WHERE priority = 'HIGH') AS high_priority_tickets,
        (SELECT COUNT(*) FROM tickets WHERE priority = 'MEDIUM') AS medium_priority_tickets,
        (SELECT COUNT(*) FROM tickets WHERE priority = 'LOW') AS low_priority_tickets,
        (SELECT COUNT(*) FROM tickets WHERE priority = 'NORMAL') AS normal_priority_tickets,

        -- recent tickets (in last 7 days)
        (SELECT COUNT(*) FROM tickets WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_tickets
    `);

    return {
      total: parseInt(rows[0].total_tickets) || 0,
      open: parseInt(rows[0].open_tickets) || 0,
      inProgress: parseInt(rows[0].in_progress_tickets) || 0,
      resolved: parseInt(rows[0].resolved_tickets) || 0,
      closed: parseInt(rows[0].closed_tickets) || 0,
      highPriority: parseInt(rows[0].high_priority_tickets) || 0,
      mediumPriority: parseInt(rows[0].medium_priority_tickets) || 0,
      lowPriority: parseInt(rows[0].low_priority_tickets) || 0,
      normalPriority: parseInt(rows[0].normal_priority_tickets) || 0,
      recent: parseInt(rows[0].recent_tickets) || 0,
    };
  }

  // ---------------- Recent Ticket Activity ----------------
  async getRecentTicketActivity() {
    const { rows } = await this.db.query(`
      SELECT 
        id::text,
        subject,
        status,
        priority,
        created_at,
        'ticket' AS type,
        created_at AS timestamp,
        CASE 
          WHEN priority = 'HIGH' THEN 'bg-red-100 text-red-800'
          WHEN priority = 'MEDIUM' THEN 'bg-orange-100 text-orange-800'
          WHEN priority = 'LOW' THEN 'bg-blue-100 text-blue-800'
          ELSE 'bg-gray-100 text-gray-800'
        END AS color_class
      FROM tickets
      ORDER BY created_at DESC
      LIMIT 5
    `);

    return rows.map((r) => ({
      ...r,
      timeAgo: this.getTimeAgo(r.timestamp),
    }));
  }

  // ---------------- Payment Stats ----------------
  async getPaymentStats() {
    const { rows } = await this.db.query(`
      SELECT 
        -- total payments
        (SELECT COUNT(*) FROM payments) AS total_payments,

        -- payment amounts
        (SELECT COALESCE(SUM(amount), 0) FROM payments) AS total_amount,
        (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'COMPLETED') AS completed_amount,
        (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'PENDING') AS pending_amount,

        -- payment methods
        (SELECT COUNT(*) FROM payments WHERE payment_method = 'ONLINE') AS online_payments,
        (SELECT COUNT(*) FROM payments WHERE payment_method = 'CASH') AS cash_payments,
        (SELECT COUNT(*) FROM payments WHERE payment_method = 'BANK_TRANSFER') AS bank_transfer_payments,
        (SELECT COUNT(*) FROM payments WHERE payment_method = 'UPI') AS upi_payments,

        -- recent payments (in last 7 days)
        (SELECT COUNT(*) FROM payments WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_payments,
        (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_amount
    `);

    return {
      total: parseInt(rows[0].total_payments) || 0,
      totalAmount: parseFloat(rows[0].total_amount) || 0,
      completedAmount: parseFloat(rows[0].completed_amount) || 0,
      pendingAmount: parseFloat(rows[0].pending_amount) || 0,
      onlinePayments: parseInt(rows[0].online_payments) || 0,
      cashPayments: parseInt(rows[0].cash_payments) || 0,
      bankTransferPayments: parseInt(rows[0].bank_transfer_payments) || 0,
      upiPayments: parseInt(rows[0].upi_payments) || 0,
      recentPayments: parseInt(rows[0].recent_payments) || 0,
      recentAmount: parseFloat(rows[0].recent_amount) || 0,
    };
  }

  // ---------------- System Health ----------------
  async getSystemHealth() {
    try {
      const [dbHealth, activeUsers, storageStats] = await Promise.all([
        this.checkDatabaseHealth(),
        this.getActiveUsersCount(),
        this.getStorageStatistics(),
      ]);

      return {
        database: dbHealth,
        activeUsers,
        storage: storageStats,
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error("Error fetching system health:", error);
      throw error;
    }
  }

  private async checkDatabaseHealth() {
    const startTime = Date.now();
    try {
      await this.db.query("SELECT 1");
      const responseTime = Date.now() - startTime;

      const connections = await this.db.query(`
        SELECT 
          count(*) as total_connections,
          count(*) FILTER (WHERE state = 'active') as active_connections,
          count(*) FILTER (WHERE state = 'idle') as idle_connections
        FROM pg_stat_activity
        WHERE datname = current_database()
      `);

      return {
        status: "healthy",
        responseTime: `${responseTime}ms`,
        connections: connections.rows[0],
      };
    } catch (error) {
      return {
        status: "unhealthy",
        responseTime: `${Date.now() - startTime}ms`,
        error: (error as Error).message,
      };
    }
  }

  private async getActiveUsersCount() {
    try {
      const { rows } = await this.db.query(`
        SELECT COUNT(DISTINCT user_id) as active_users
        FROM payments
        WHERE created_at >= NOW() - INTERVAL '1 hour'
        UNION ALL
        SELECT COUNT(DISTINCT user_id) as active_users
        FROM tickets
        WHERE created_at >= NOW() - INTERVAL '1 hour'
      `);
      
      // Combine results from both tables
      const totalActive = rows.reduce((sum, row) => sum + parseInt(row.active_users || 0), 0);
      return totalActive;
    } catch {
      return 0;
    }
  }

  private async getStorageStatistics() {
    try {
      const { rows } = await this.db.query(`
        SELECT 
          (SELECT COUNT(*) FROM users) as user_count,
          (SELECT COUNT(*) FROM blogs) as blog_count,
          (SELECT COUNT(*) FROM payments) as payment_count,
          (SELECT COUNT(*) FROM tickets) as ticket_count,
          (SELECT pg_size_pretty(pg_database_size(current_database()))) as db_size
      `);
      return rows[0];
    } catch {
      return {
        user_count: 0,
        blog_count: 0,
        payment_count: 0,
        ticket_count: 0,
        db_size: "Unknown",
      };
    }
  }

  // ---------------- User Growth Stats ----------------
  async getUserGrowthStats() {
    const { rows } = await this.db.query(`
      SELECT 
        DATE(created_at) as date,
        COUNT(*) as new_users
      FROM users
      WHERE created_at >= NOW() - INTERVAL '30 days'
      GROUP BY DATE(created_at)
      ORDER BY date
    `);

    return rows.map(row => ({
      date: row.date,
      newUsers: parseInt(row.new_users) || 0,
    }));
  }

  // ---------------- Membership Stats ----------------
  async getMembershipStats() {
    const { rows } = await this.db.query(`
      SELECT 
        -- profiles with membership
        (SELECT COUNT(*) FROM profile WHERE membership_type IS NOT NULL) AS with_membership,
        
        -- crypto users
        (SELECT COUNT(*) FROM profile WHERE crypto_wallet IS NOT NULL OR crypto_exchange IS NOT NULL) AS crypto_users,
        
        -- users with active plans
        (SELECT COUNT(DISTINCT p.user_id) 
         FROM profile p 
         JOIN plans pk ON p.plan_id = pk.id 
         WHERE pk.is_active = true) AS active_plan_users,
        
        -- legacy users
        (SELECT COUNT(*) FROM users WHERE legacy_user_flag = true) AS legacy_users
    `);

    return {
      withMembership: parseInt(rows[0].with_membership) || 0,
      cryptoUsers: parseInt(rows[0].crypto_users) || 0,
      activeplanUsers: parseInt(rows[0].active_plan_users) || 0,
      legacyUsers: parseInt(rows[0].legacy_users) || 0,
    };
  }

  private getTimeAgo(timestamp: string): string {
    const now = new Date();
    const time = new Date(timestamp);
    const diff = Math.floor((now.getTime() - time.getTime()) / 1000);
    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
    return time.toLocaleDateString();
  }
}