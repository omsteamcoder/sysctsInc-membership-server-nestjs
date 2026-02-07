import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  Request,
  UploadedFiles,
  UseInterceptors,
  Delete,
} from "@nestjs/common";
import { TicketsService } from "./tickets.service";
import { CreateTicketDto } from "./dto/create-ticket.dto";
import { UpdateTicketDto } from "./dto/update-ticket.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { diskStorage } from "multer";
import { extname } from "path";
import * as fs from "fs";
import { FilesInterceptor } from "@nestjs/platform-express/multer/interceptors/files.interceptor";

const ticketStorage = {
  storage: diskStorage({
    destination: "./uploads/tickets",
    filename: (req, file, callback) => {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      const ext = extname(file.originalname);
      const filename = `ticket-${uniqueSuffix}${ext}`;
      callback(null, filename);
    },
  }),
  fileFilter: (req, file, callback) => {
    const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|txt/;
    const extname = allowedTypes.test(file.originalname.toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);

    if (mimetype && extname) {
      return callback(null, true);
    } else {
      callback(new Error("Only image and document files are allowed"), false);
    }
  },
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
  },
};

@Controller("tickets")
@UseGuards(JwtAuthGuard, RolesGuard)
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  @Roles("admin", "user")
  @UseInterceptors(FilesInterceptor("attachments", 5, ticketStorage))
  create(
    @UploadedFiles() files: Express.Multer.File[],
    @Body() createTicketDto: CreateTicketDto,
    @Request() req,
  ) {
    // Extract file URLs
    const attachments =
      files?.map((file) => `/uploads/tickets/${file.filename}`) || [];

    // If user_id not provided, use current user's ID
    if (!createTicketDto.user_id && req.user) {
      createTicketDto.user_id = req.user.userId;
    }

    // Add attachments to the data
    const data = {
      ...createTicketDto,
      attachments,
    };

    return this.ticketsService.create(data);
  }

  // Update addComment endpoint to handle file uploads:
  @Post(":id/comments")
  @Roles("admin", "user")
  @UseInterceptors(FilesInterceptor("attachments", 5, ticketStorage))
  addComment(
    @Param("id", ParseIntPipe) id: number,
    @Body("comment") comment: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Request() req,
  ) {
    // Extract file URLs
    const attachments =
      files?.map((file) => `/uploads/tickets/${file.filename}`) || [];

    return this.ticketsService.addComment(id, req.user, comment, attachments);
  }

  @Get()
  @Roles("admin")
  findAll(
    @Query("status") status?: string,
    @Query("priority") priority?: string,
    @Query("category") category?: string,
    @Query("assigned_admin") assigned_admin?: string,
    @Query("user_id") user_id?: string,
    @Query("search") search?: string,
  ) {
    const filters: any = {};
    if (status) filters.status = status;
    if (priority) filters.priority = priority;
    if (category) filters.category = category;
    if (assigned_admin) filters.assigned_admin = parseInt(assigned_admin, 10);
    if (user_id) filters.user_id = parseInt(user_id, 10);
    if (search) filters.search = search;

    return this.ticketsService.findAll(filters);
  }

  @Get("my-tickets")
  @Roles("admin", "user")
  getMyTickets(@Request() req) {
    return this.ticketsService.getByUserId(req.user.userId);
  }

  @Get("user/:userId")
  @Roles("admin")
  getByUser(@Param("userId", ParseIntPipe) userId: number) {
    return this.ticketsService.getByUserId(userId);
  }

  @Get(":id")
  @Roles("admin", "user")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.ticketsService.findOne(id);
  }

  @Put(":id")
  @Roles("admin", "user")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() updateTicketDto: UpdateTicketDto,
    @Request() req,
  ) {
    return this.ticketsService.update(id, updateTicketDto, req.user);
  }

  @Put(":id/assign")
  @Roles("admin")
  assignToAdmin(
    @Param("id", ParseIntPipe) id: number,
    @Body("admin_id", ParseIntPipe) adminId: number,
  ) {
    return this.ticketsService.assignToAdmin(id, adminId);
  }

  @Put(":id/status")
  @Roles("admin")
  updateStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body("status") status: string,
  ) {
    return this.ticketsService.updateStatus(id, status);
  }

  @Get(":id/comments")
  @Roles("admin", "user")
  getComments(@Param("id", ParseIntPipe) id: number) {
    return this.ticketsService.getComments(id);
  }

  @Get("stats/summary")
  @Roles("admin")
  getStats() {
    return this.ticketsService.getStats();
  }

  @Get("stats/priority")
  @Roles("admin")
  getPriorityStats() {
    return this.ticketsService.getPriorityStats();
  }

  @Post("ticket-uploads")
  @UseInterceptors(
    FilesInterceptor("files", 10, {
      storage: diskStorage({
        destination: "./uploads/tickets",
        filename: (req, file, callback) => {
          const uniqueSuffix =
            Date.now() + "-" + Math.round(Math.random() * 1e9);
          const ext = extname(file.originalname);
          const filename = `ticket-${uniqueSuffix}${ext}`;
          callback(null, filename);
        },
      }),
      fileFilter: (req, file, callback) => {
        const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|txt/;
        const mimetype = allowedTypes.test(file.mimetype);

        if (mimetype) {
          return callback(null, true);
        } else {
          callback(
            new Error("Only image and document files are allowed"),
            false,
          );
        }
      },
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB
      },
    }),
  )
  uploadFiles(@UploadedFiles() files: Express.Multer.File[]) {
    return files.map((file) => ({
      url: `/uploads/tickets/${file.filename}`,
      filename: file.filename,
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
    }));
  }

  @Delete(":filename")
  deleteFile(@Param("filename") filename: string) {
    const fs = require("fs");
    const path = require("path");

    const filePath = path.join("./uploads/tickets", filename);

    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return { success: true, message: "File deleted successfully" };
    }

    return { success: false, message: "File not found" };
  }
}
