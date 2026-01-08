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
        -- simple counts
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM blogs) AS blogs,
        (SELECT COUNT(*) FROM courses) AS courses,
        (SELECT COUNT(*) FROM student_profiles) AS student_profiles,
        (SELECT COUNT(*) FROM career_applications) AS applications,

        -- careers (last 90 days)
        (SELECT COUNT(*) FROM careers WHERE created_at >= NOW() - INTERVAL '90 days') AS active_careers,

        -- pending applications
        (SELECT COUNT(*) FROM career_applications WHERE status = 'pending') AS pending_applications,

        -- recent activity
        (SELECT COUNT(*) FROM career_applications WHERE applied_at >= NOW() - INTERVAL '7 days') AS recent_applications,
        (SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_users,

        -- center stats
        (SELECT COUNT(*) FROM centers) AS center_count,
        (SELECT COALESCE(SUM(CAST(REGEXP_REPLACE(capacity, '\\D','','g') AS INT)),0) FROM centers) AS total_capacity,
        (SELECT AVG(CAST(REGEXP_REPLACE(capacity, '\\D','','g') AS INT)) FROM centers WHERE REGEXP_REPLACE(capacity, '\\D','','g') <> '') AS avg_capacity
    `);

      const r = rows[0];

      const result = {
        users: parseInt(r.users),
        blogs: parseInt(r.blogs),
        activeCareers: parseInt(r.active_careers),
        applications: parseInt(r.applications),
        centers: parseInt(r.center_count),
        totalCenterCapacity: parseInt(r.total_capacity) || 0,
        avgCenterCapacity: parseFloat(r.avg_capacity) || 0,
        courses: parseInt(r.courses),
        studentProfiles: parseInt(r.student_profiles),
        pendingApplications: parseInt(r.pending_applications),
        recentApplications: parseInt(r.recent_applications),
        recentUsers: parseInt(r.recent_users),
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
          SELECT 'career_application' as type,
            CONCAT(applicant_name, ' applied for ', job_title) as message,
            applied_at as timestamp,
            id::text as id,
            'bg-green-100 text-green-800' as color_class
          FROM career_applications ORDER BY applied_at DESC LIMIT 5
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
          SELECT 'course' as type,
            CONCAT('New course: ', title) as message,
            created_at as timestamp,
            slug as id,
            'bg-orange-100 text-orange-800' as color_class
          FROM courses ORDER BY created_at DESC LIMIT 5
        )
        ORDER BY timestamp DESC
        LIMIT 15
      `);

      const result = rows.map((r) => ({
        ...r,
        timeAgo: this.getTimeAgo(r.timestamp),
      }));
      await this.cache.set(cacheKey, result, 60); // cache 60 seconds
      return result;
    } catch (error) {
      this.logger.error("Error fetching recent activities:", error);
      throw error;
    }
  }

  // ---------------- Application Stats ----------------
  async getApplicationStats() {
    const cacheKey = "dashboard:application-stats";
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    try {
      const { rows } = await this.db.query(`
        SELECT status, COUNT(*) as count,
          COUNT(*) * 100.0 / (SELECT COUNT(*) FROM career_applications) as percentage
        FROM career_applications
        GROUP BY status
        ORDER BY count DESC
      `);
      const totalQuery = await this.db.query(
        "SELECT COUNT(*) as total FROM career_applications"
      );
      const recentQuery = await this.db.query(`
        SELECT COUNT(*) as recent
        FROM career_applications
        WHERE applied_at >= NOW() - INTERVAL '7 days'
      `);

      const result = {
        total: parseInt(totalQuery.rows[0].total),
        recent: parseInt(recentQuery.rows[0].recent),
        byStatus: rows.map((row) => ({
          status: row.status,
          count: parseInt(row.count),
          percentage: parseFloat(row.percentage) || 0,
        })),
      };

      await this.cache.set(cacheKey, result, 60);
      return result;
    } catch (error) {
      this.logger.error("Error fetching application stats:", error);
      throw error;
    }
  }

  async getTestStats() {
    const { rows } = await this.db.query(`
    SELECT
      -- total tests
      (SELECT COUNT(*) FROM tests) AS total_tests,

      -- tests in future
      (SELECT COUNT(*) FROM tests WHERE window_start > NOW()) AS upcoming_tests,

      -- tests currently running
      (SELECT COUNT(*) FROM tests 
       WHERE window_start <= NOW() AND window_end >= NOW()) AS active_tests,

      -- completed tests 
      (SELECT COUNT(*) FROM tests WHERE window_end < NOW()) AS completed_tests,

      -- published tests
      (SELECT COUNT(*) FROM tests WHERE status = 'published') AS published_tests,

      -- recently created tests (in last 7 days)
      (SELECT COUNT(*) FROM tests WHERE created_at >= NOW() - INTERVAL '7 days') AS recent_tests
  `);

    return {
      total: parseInt(rows[0].total_tests),
      upcoming: parseInt(rows[0].upcoming_tests),
      active: parseInt(rows[0].active_tests),
      completed: parseInt(rows[0].completed_tests),
      published: parseInt(rows[0].published_tests),
      recent: parseInt(rows[0].recent_tests),
    };
  }
  async getRecentTestActivity() {
    const { rows } = await this.db.query(`
    SELECT 
      id::text,
      title,
      window_start,
      window_end,
      status,
      created_at,
      'test' AS type,
      created_at AS timestamp,
      'bg-red-100 text-red-800' AS color_class
    FROM tests
    ORDER BY created_at DESC
    LIMIT 5
  `);

    return rows.map((r) => ({
      ...r,
      timeAgo: this.getTimeAgo(r.timestamp),
    }));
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
        FROM user_sessions
        WHERE last_activity >= NOW() - INTERVAL '30 minutes'
      `);
      return parseInt(rows[0]?.active_users || 0);
    } catch {
      return 0;
    }
  }

  private async getStorageStatistics() {
    try {
      const { rows } = await this.db.query(`
        SELECT 
          (SELECT COUNT(*) FROM blogs) as blog_count,
          (SELECT COUNT(*) FROM career_applications) as application_count,
          (SELECT COUNT(*) FROM users) as user_count,
          (SELECT pg_size_pretty(pg_database_size(current_database()))) as db_size
      `);
      return rows[0];
    } catch {
      return {
        blog_count: 0,
        application_count: 0,
        user_count: 0,
        db_size: "Unknown",
      };
    }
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
