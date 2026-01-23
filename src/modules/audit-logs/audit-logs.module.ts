import { Module } from '@nestjs/common';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsResolver } from './audit-logs.resolver';


@Module({
  controllers: [AuditLogsController],
  providers: [AuditLogsService,AuditLogsResolver],
  exports: [AuditLogsService],
})
export class AuditLogsModule {}