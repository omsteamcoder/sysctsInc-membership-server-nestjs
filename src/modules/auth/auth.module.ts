import { Module } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { JwtStrategy } from "./jwt.strategy";
import { EmailModule } from "../email/email.module";
import { AuditLogsService } from "modules/audit-logs/audit-logs.service";

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: Number(process.env.JWT_EXPIRATION) || 604800 },
    }),
    EmailModule, // Add this line
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy,AuditLogsService],
  exports: [AuthService, PassportModule, JwtModule],
})
export class AuthModule {}
