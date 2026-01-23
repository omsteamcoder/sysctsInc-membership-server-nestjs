import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { PaymentsResolver } from './payments.resolver';
import { AuditLogsModule } from 'modules/audit-logs/audit-logs.module';
import { RazorpayService } from './services/razorpay.service';


@Module({
  imports:[AuditLogsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService,PaymentsResolver,RazorpayService],
  exports: [PaymentsService],
})
export class PaymentsModule {}