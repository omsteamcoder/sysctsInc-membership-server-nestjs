import {
  Controller,
  Get,
  Param,
  Patch,
  Delete,
  Body,
  UseGuards,
  Inject,
  Post,
  Query,
  Put,
  UseInterceptors,
  UploadedFile,
  Req,
  ParseIntPipe,
} from "@nestjs/common";
import { UsersService } from "./users.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { EmailService } from "../email/email.service";
import { RedisCacheService } from "../../common/redis-cache.service";
import { FileInterceptor } from "@nestjs/platform-express";

@Controller("users")
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    @Inject(EmailService) private readonly emailService: EmailService,
    @Inject(RedisCacheService) private readonly cache: RedisCacheService,
  ) {}

  @Post("bulk-onboard")
  @Roles("admin")
  @UseInterceptors(FileInterceptor("file"))
  async bulkOnboard(
    @UploadedFile() file: Express.Multer.File,
    @Query("mode") mode: string = "safe", // 'safe', 'update', 'skip'
  ) {
    return this.usersService.processBulkUpload(file.buffer, mode);
  }
  @Post("bulk-validate")
  @Roles("admin")
  @UseInterceptors(FileInterceptor("file"))
  async bulkValidate(@UploadedFile() file: Express.Multer.File) {
    return this.usersService.validateBulkImport(file.buffer);
  }
  @Get("deleted")
  @Roles("admin")
  getDeletedUsers() {
    return this.usersService.getDeletedUsers();
  }
  @Post()
  @Roles("admin")
  async create(
    @Body()
    createUserDto: {
      name: string;
      email: string;
      mobile?: string;
      password: string;
      role_id?: number;
      legacy_user_flag?: boolean;
      registration_source?: string;
    },
  ) {
    return this.usersService.create(createUserDto);
  }

  @Get("performance/metrics")
  @Roles("admin")
  async getPerformanceMetrics() {
    const startTime = Date.now();

    const [queueMetrics, dbHealth, redisHealth, cacheMetrics, userMetrics] =
      await Promise.all([
        this.emailService.getQueueMetrics(),
        this.usersService.checkDatabaseConnection(),
        this.usersService.checkRedisConnection(),
        this.cache.getMetrics(),
        this.usersService.getPerformanceMetrics(),
      ]);

    const responseTime = Date.now() - startTime;

    return {
      timestamp: new Date().toISOString(),
      responseTime: `${responseTime}ms`,
      system: {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        nodeVersion: process.version,
        platform: process.platform,
      },
      services: {
        database: dbHealth,
        redis: redisHealth,
        emailQueue: queueMetrics,
      },
      performance: {
        cache: cacheMetrics,
        users: userMetrics,
        activeRequests: "Middleware stats not available",
      },
      environment: {
        nodeEnv: process.env.NODE_ENV || "development",
        redisHost: process.env.REDIS_HOST,
        dbPoolMax: process.env.DB_POOL_MAX,
      },
    };
  }

  @Delete(":id")
  @Roles("admin")
  softDelete(@Param("id", ParseIntPipe) id: number, @Req() req) {
    return this.usersService.softDeleteUser(id, req.user.id);
  }

  @Delete(":id/hard")
  @Roles("admin")
  hardDelete(@Param("id", ParseIntPipe) id: number) {
    return this.usersService.hardDeleteUser(id);
  }
  @Get()
  @Roles("admin")
  getAll(
    @Query() query: { role?: string; legacy_user?: boolean; search?: string },
  ) {
    return this.usersService.getAll(query);
  }

  @Get(":id")
  @Roles("admin", "ticket_handler", "user")
  getById(@Param("id") id: number) {
    return this.usersService.getById(id);
  }

  @Post(":id/send-legacy-login")
  @Roles("admin")
  async sendLegacyLogin(@Param("id", ParseIntPipe) id: number, @Req() req) {
    return this.usersService.sendLegacyLogin(id, req.user.id);
  }

  @Patch(":id")
  @Roles("admin")
  update(
    @Param("id") id: number,
    @Body()
    body: {
      name?: string;
      email?: string;
      mobile?: string;
      password?: string;
      legacy_user_flag?: boolean;
    },
  ) {
    return this.usersService.update(id, body);
  }

  // Assign/change user role
  @Patch(":id/role")
  @Roles("admin")
  async assignRole(@Param("id") id: number, @Body() body: { role_id: number }) {
    return this.usersService.assignRole(id, body.role_id);
  }

  // Toggle legacy user flag
  @Patch(":id/legacy-flag")
  @Roles("admin")
  async toggleLegacyFlag(
    @Param("id") id: number,
    @Body() body: { legacy_user_flag: boolean },
  ) {
    return this.usersService.update(id, {
      legacy_user_flag: body.legacy_user_flag,
    });
  }

  // Enable user login by setting a temporary password
  @Patch(":id/enable")
  @Roles("admin")
  async enableUser(
    @Param("id") id: number,
    @Body() body: { temporaryPassword?: string },
  ) {
    return this.usersService.enableUser(id, body.temporaryPassword);
  }

  // Disable user login by clearing password hash
  @Patch(":id/disable")
  @Roles("admin")
  async disableUser(@Param("id") id: number) {
    return this.usersService.disableUser(id);
  }

  @Patch(":id/restore")
  @Roles("admin")
  restore(@Param("id", ParseIntPipe) id: number) {
    return this.usersService.restoreUser(id);
  }
}
