import { Controller, Post, Body, Res, Get, Query } from "@nestjs/common";
import { Response } from "express";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import {
  BadRequestException,
  InternalServerErrorException,
} from "@nestjs/common";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  async register(@Body() body: RegisterDto) {
    return this.authService.register(
      body.name,
      body.email,
      body.role,
      body.fullName,
      body.parentName,
      body.gender,
      body.dob,
      body.mobile,
      body.studyingClass,
      body.school,
      body.board,
      body.district,
    );
  }

  @Post("login")
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) res: Response
  ) {
    const { user, token } = await this.authService.login(
      body.email,
      body.password
    );

    // Set HTTP-only cookie
    res.cookie("auth_token", token, {
      httpOnly: true,
      secure: process.env.APP_ENV === "production",
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000, // 1 day
    });

    return { token, user };
  }

  // auth.controller.ts
  @Get("verify-email")
  async verifyEmail(@Query("token") token: string) {
    try {
      const result = await this.authService.verifyEmail(token);
      return {
        success: true,
        message: result.message || "Email verified successfully",
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new BadRequestException({
          success: false,
          message: error.message,
        });
      }
      throw new InternalServerErrorException({
        success: false,
        message: "Email verification failed",
      });
    }
  }

  @Post("resend-verification")
  async resendVerification(@Body() body: { email: string }) {
    return this.authService.resendVerification(body.email);
  }
  @Get("user-status")
  async getUserStatus(@Query("email") email: string) {
    try {
      if (!email) {
        throw new BadRequestException("Email is required");
      }

      const userStatus = await this.authService.getUserStatus(email);

      return {
        success: true,
        data: userStatus,
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new BadRequestException({
          success: false,
          message: error.message,
        });
      }
      throw new InternalServerErrorException({
        success: false,
        message: "Failed to get user status",
      });
    }
  }
  @Post("forgot-password")
  async forgotPassword(@Body() body: { email: string }) {
    return this.authService.forgotPassword(body.email);
  }

  @Post("reset-password")
  async resetPassword(@Body() body: { token: string; password: string }) {
    return this.authService.resetPassword(body.token, body.password);
  }
}
