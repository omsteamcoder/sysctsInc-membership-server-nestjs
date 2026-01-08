import { Controller, Get, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { DashboardService } from "./dashboard.service";

@Controller("dashboard")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("admin")
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get("stats")
  getDashboardStats() {
    return this.dashboardService.getDashboardStats();
  }

  @Get("recent-activities")
  getRecentActivities() {
    return this.dashboardService.getRecentActivities();
  }

  @Get("application-stats")
  getApplicationStats() {
    return this.dashboardService.getApplicationStats();
  }

  @Get("system-health")
  getSystemHealth() {
    return this.dashboardService.getSystemHealth();
  }

  @Get("quick-stats")
  async getQuickStats() {
    const [stats, activities, appStats, testStats, recentTests] =
      await Promise.all([
        this.dashboardService.getDashboardStats(),
        this.dashboardService.getRecentActivities(),
        this.dashboardService.getApplicationStats(),
        this.dashboardService.getTestStats(),
        this.dashboardService.getRecentTestActivity(),
      ]);

    return {
      overview: stats,
      recentActivities: activities.slice(0, 8),
      applicationStats: appStats,
      testStats,
      recentTests,
      timestamp: new Date().toISOString(),
    };
  }
}
