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

  @Get("payment-stats")
  getPaymentStats() {
    return this.dashboardService.getPaymentsStats(); // Using renamed method
  }

  @Get("ticket-stats")
  getTicketStats() {
    return this.dashboardService.getTicketStats();
  }

  @Get("membership-stats")
  getMembershipStats() {
    return this.dashboardService.getMembershipStats();
  }

  @Get("user-growth")
  getUserGrowthStats() {
    return this.dashboardService.getUserGrowthStats();
  }

  @Get("system-health")
  getSystemHealth() {
    return this.dashboardService.getSystemHealth();
  }

  @Get("quick-stats")
  async getQuickStats() {
    const [
      stats, 
      activities, 
      paymentStats, 
      ticketStats, 
      membershipStats,
      recentTickets
    ] = await Promise.all([
      this.dashboardService.getDashboardStats(),
      this.dashboardService.getRecentActivities(),
      this.dashboardService.getPaymentStats(),
      this.dashboardService.getTicketStats(),
      this.dashboardService.getMembershipStats(),
      this.dashboardService.getRecentTicketActivity(),
    ]);

    return {
      overview: stats,
      recentActivities: activities.slice(0, 10),
      paymentStats,
      ticketStats,
      membershipStats,
      recentTickets,
      timestamp: new Date().toISOString(),
    };
  }
}