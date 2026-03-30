import { Module, NestModule, MiddlewareConsumer } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { BullModule, Process } from "@nestjs/bull";
import { AuthModule } from "./modules/auth/auth.module";
import { UsersModule } from "./modules/users/users.module";
import { EmailModule } from "./modules/email/email.module";
import { ProfileModule } from "./modules/profile/profile.module";
import { BlogsModule } from "modules/blogs/blogs.module";
import { ImageOptimizationModule } from "modules/image-optimization/image-optimization.module";
import { UploadModule } from "modules/upload/upload.module";
import { DashboardModule } from "modules/dashboard/dashboard.module";
import { GraphQLModule } from "@nestjs/graphql";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { join } from "path";
import { LoggerMiddleware } from "./common/logger.middleware";
import { PerformanceMiddleware } from "./common/performance.middleware";
import { ImageOptimizationMiddleware } from "common/image-optimization.middleware";
import { DatabaseModule } from "./db/database.module";
import { CacheModule } from "./common/cache.module";
import { plansModule } from "modules/plans/plan.module";
import { PaymentsModule } from "modules/payments/payments.module";
import { TicketsModule } from "modules/tickets/tickets.module";
import { AuditLogsModule } from "modules/audit-logs/audit-logs.module";
import { ToursModule } from "modules/tours/tours.module";
import { KycModule } from "./modules/kyc/kyc.module";
import { MembershipModule } from "./modules/membership/membership.module";
import { ReferralModule } from "./modules/referral/referral.module";
import { ConfigModule } from '@nestjs/config';



@Module({
  imports: [
     ConfigModule.forRoot({ isGlobal: true }), // ✅ REQUIRED
    // 👇 Import your global infrastructure modules here
    DatabaseModule,
    CacheModule,

    // Third-party modules
    BullModule.forRoot({
      prefix: process.env.REDIS_PREFIX,
      redis: {
        host: process.env.REDIS_HOST,
        port: Number(process.env.REDIS_PORT),
        ...(process.env.REDIS_PASSWORD && {
          password: process.env.REDIS_PASSWORD,
        }),
        db: Number(process.env.REDIS_DB),
      },
      defaultJobOptions: {
        removeOnComplete: 100,
        removeOnFail: 100,
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
      },
    }),

    // Feature modules
    AuthModule,
    UsersModule,
    EmailModule,
    ProfileModule,
      KycModule,   
      MembershipModule,
      ReferralModule,
    BlogsModule,
    ImageOptimizationModule,
    UploadModule,
    DashboardModule,
    plansModule,
    PaymentsModule,
    TicketsModule,
    AuditLogsModule,
    ToursModule,
    // GraphQL setup
    ScheduleModule.forRoot(),
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: join(process.cwd(), "src/schema.gql"),
      context: ({ req }) => ({ req }),
      graphiql: true,
      subscriptions: { "graphql-ws": true },
      playground: false,
      introspection: true,
      cache: "bounded",
    }),
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(PerformanceMiddleware)
      .forRoutes("*")
      .apply(LoggerMiddleware)
      .forRoutes("*");
  }
}
