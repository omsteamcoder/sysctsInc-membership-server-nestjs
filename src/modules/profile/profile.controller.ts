import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Req,
  UseGuards,
  Param,
  ParseIntPipe,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from "@nestjs/common";
import { ProfileService } from "./profile.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { FileUploadInterceptor } from "../../common/file-upload.interceptor";

@Controller("profile")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProfileController {
  constructor(private readonly service: ProfileService) {}

  // ========================
  // USER: Own profile
  // ========================
  @Get()
  @Roles("admin", "ticket_handler", "user", "old_user")
  async getOwn(@Req() req) {
    return this.service.getByUserId(req.user.userId);
  }

  @Get("all-with-profiles")
  @Roles("admin", "ticket_handler")
  async getAllWithProfiles() {
    return this.service.getAllWithProfiles();
  }

  @Get("deleted")
  @Roles("admin")
  getDeletedUsers() {
    return this.service.getDeletedUsersWithProfiles();
  }

  @Post()
  @Roles("admin", "ticket_handler", "user")
  async createOrUpdateOwn(@Req() req, @Body() body: any) {
    return this.service.createOrUpdate(req.user.userId, body);
  }

  @Patch()
  @Roles("admin", "ticket_handler", "user")
  async updateOwn(@Req() req, @Body() body: any) {
    return this.service.update(req.user.userId, body);
  }

  @Delete()
  @Roles("admin", "user")
  async deleteOwn(@Req() req) {
    return this.service.delete(req.user.userId);
  }

  @Post("profile-picture")
  @Roles("admin", "user", "old_user")
  @UseInterceptors(FileUploadInterceptor("file", "uploads/profile"))
  async uploadProfilePicture(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    if (!file) {
      throw new BadRequestException("No file uploaded");
    }

    const userId = req.user.userId; // from JWT

    return this.service.updateProfilePicture(userId, file);
  }

  // ========================
  // ADMIN: Any user by ID
  // ========================
  @Get(":id")
  @Roles("admin", "ticket_handler")
  async getById(@Param("id") userId: number) {
    return this.service.getByUserId(userId);
  }

  @Post(":id")
  @Roles("admin", "ticket_handler")
  async createOrUpdateById(@Param("id") userId: number, @Body() body: any) {
    return this.service.createOrUpdate(userId, body);
  }
  @Patch(":id")
  @Roles("admin", "ticket_handler")
  async updateById(
    @Param("id", ParseIntPipe) userId: number,
    @Body() body: any,
  ) {
    return this.service.update(userId, body);
  }

  @Delete(":id")
  @Roles("admin")
  softDelete(@Param("id", ParseIntPipe) id: number) {
    return this.service.softDeleteProfile(id);
  }

  @Patch(":id/restore")
  @Roles("admin")
  restore(@Param("id", ParseIntPipe) id: number) {
    return this.service.restoreProfile(id);
  }

  @Delete(":id/hard")
  @Roles("admin")
  hardDelete(@Param("id", ParseIntPipe) id: number) {
    return this.service.hardDeleteProfile(id);
  }
}
