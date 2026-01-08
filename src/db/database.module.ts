import { Module, Global } from '@nestjs/common';
import { PostgresService } from './postgres.service';

@Global() // 👈 makes it available app-wide without re-imports
@Module({
  providers: [PostgresService],
  exports: [PostgresService],
})
export class DatabaseModule {}
