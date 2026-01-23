import {
  Controller,
  Get,
  Query,
  UseGuards,
  ParseIntPipe,
  Param,
  Delete,
} from '@nestjs/common';
import { AuditLogsService } from './audit-logs.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@Controller('audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Get()
  @Roles('admin')
  findAll(
    @Query('adminId') adminId?: string,
    @Query('targetUserId') targetUserId?: string,
    @Query('action') action?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const filters: any = {};
    if (adminId) filters.adminId = parseInt(adminId, 10);
    if (targetUserId) filters.targetUserId = parseInt(targetUserId, 10);
    if (action) filters.action = action;
    if (startDate) filters.startDate = new Date(startDate);
    if (endDate) filters.endDate = new Date(endDate);
    if (page) filters.page = parseInt(page, 10);
    if (limit) filters.limit = parseInt(limit, 10);
    
    return this.auditLogsService.findAll(filters);
  }

  @Get('recent')
  @Roles('admin')
  getRecent(@Query('days') days?: string) {
    const daysNum = days ? parseInt(days, 10) : 7;
    return this.auditLogsService.getRecentActions(daysNum);
  }

  @Get('stats/actions')
  @Roles('admin')
  getActionStats(@Query('days') days?: string) {
    const daysNum = days ? parseInt(days, 10) : 30;
    return this.auditLogsService.getActionStats(daysNum);
  }

  @Get('stats/most-active')
  @Roles('admin')
  getMostActiveAdmins(@Query('days') days?: string) {
    const daysNum = days ? parseInt(days, 10) : 30;
    return this.auditLogsService.getMostActiveAdmins(daysNum);
  }

  @Get('admin/:adminId')
  @Roles('admin')
  findByAdmin(
    @Param('adminId', ParseIntPipe) adminId: number,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 50;
    return this.auditLogsService.findByAdmin(adminId, pageNum, limitNum);
  }

  @Get('target-user/:targetUserId')
  @Roles('admin')
  findByTargetUser(
    @Param('targetUserId', ParseIntPipe) targetUserId: number,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 50;
    return this.auditLogsService.findByTargetUser(targetUserId, pageNum, limitNum);
  }

  @Delete('cleanup')
  @Roles('admin')
  cleanupOldLogs(@Query('days') days?: string) {
    const daysToKeep = days ? parseInt(days, 10) : 90;
    return this.auditLogsService.cleanupOldLogs(daysToKeep);
  }
}