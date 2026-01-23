import { Resolver, Query, Args, Int } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { AuditLogsService } from './audit-logs.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AuditLogType } from './dto/audit-log.type';
import { AuditLogsResponseType } from './dto/audit-logs-response.type';
import { AuditLogStatsType } from './dto/audit-log-stats.type';
import { ActiveAdminType } from './dto/active-admin.type';

@Resolver(() => AuditLogType)
@UseGuards(JwtAuthGuard, RolesGuard)
export class AuditLogsResolver {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Query(() => AuditLogsResponseType)
  @Roles('admin')
  auditLogs(
    @Args('adminId', { type: () => Int, nullable: true }) adminId?: number,
    @Args('targetUserId', { type: () => Int, nullable: true }) targetUserId?: number,
    @Args('action', { nullable: true }) action?: string,
    @Args('startDate', { nullable: true }) startDate?: Date,
    @Args('endDate', { nullable: true }) endDate?: Date,
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ) {
    const filters: any = {};
    if (adminId) filters.adminId = adminId;
    if (targetUserId) filters.targetUserId = targetUserId;
    if (action) filters.action = action;
    if (startDate) filters.startDate = startDate;
    if (endDate) filters.endDate = endDate;
    if (page) filters.page = page;
    if (limit) filters.limit = limit;
    
    return this.auditLogsService.findAll(filters);
  }

  @Query(() => [AuditLogType])
  @Roles('admin')
  recentAuditLogs(@Args('days', { type: () => Int, nullable: true }) days?: number) {
    const daysNum = days || 7;
    return this.auditLogsService.getRecentActions(daysNum);
  }

  @Query(() => [AuditLogStatsType])
  @Roles('admin')
  auditLogStats(@Args('days', { type: () => Int, nullable: true }) days?: number) {
    const daysNum = days || 30;
    return this.auditLogsService.getActionStats(daysNum);
  }

  @Query(() => [ActiveAdminType])
  @Roles('admin')
  mostActiveAdmins(@Args('days', { type: () => Int, nullable: true }) days?: number) {
    const daysNum = days || 30;
    return this.auditLogsService.getMostActiveAdmins(daysNum);
  }

  @Query(() => AuditLogsResponseType)
  @Roles('admin')
  auditLogsByAdmin(
    @Args('adminId', { type: () => Int }) adminId: number,
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ) {
    const pageNum = page || 1;
    const limitNum = limit || 50;
    return this.auditLogsService.findByAdmin(adminId, pageNum, limitNum);
  }

  @Query(() => AuditLogsResponseType)
  @Roles('admin')
  auditLogsByTargetUser(
    @Args('targetUserId', { type: () => Int }) targetUserId: number,
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ) {
    const pageNum = page || 1;
    const limitNum = limit || 50;
    return this.auditLogsService.findByTargetUser(targetUserId, pageNum, limitNum);
  }
}