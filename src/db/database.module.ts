import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { PostgresService } from './postgres.service'; // 👈 ADD THIS

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('DB_HOST'),
        port: parseInt(config.get('DB_PORT') || '5432'),
        username: config.get('DB_USER'),
        password: config.get('DB_PASSWORD'),
        database: config.get('DB_NAME'),
        autoLoadEntities: true,
        synchronize: true,
        extra: {
          max: parseInt(config.get('DB_POOL_MAX') || '50'),
        },
      }),
    }),
  ],

  providers: [PostgresService], // 👈 ADD THIS
  exports: [PostgresService, TypeOrmModule], // 👈 ADD THIS
})
export class DatabaseModule {}