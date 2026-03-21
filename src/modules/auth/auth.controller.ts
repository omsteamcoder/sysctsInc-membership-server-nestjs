import {
  Controller,
  Post,
  Body,
  Res,
  Get,
  Query,
  Patch,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Response } from "express";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import {
  BadRequestException,
  InternalServerErrorException,
} from "@nestjs/common";
import { JwtAuthGuard } from "./jwt-auth.guard";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  async register(@Body() body: RegisterDto) {
    return this.authService.register(body);
  }

  @Post("verify-otp")
  async verifyOtp(@Body() body: { email: string; otp: string }) {
    return this.authService.verifyEmailOtp(body.email, body.otp);
  }

  @Patch("complete-profile") // Used in Step 3
  async completeProfile(@Body() body: { email: string; panNumber: string }) {
    if (!body.panNumber)
      throw new BadRequestException("PAN Number is required");
    return this.authService.updatePan(body.email, body.panNumber);
  }

  @Post("login")
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, token } = await this.authService.login(
      body.email,
      body.password,
    );

    // Set HTTP-only cookie
    res.cookie("admin_sysctsInc_token", token, {
      httpOnly: true,
      secure: process.env.APP_ENV === "production",
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000, // 1 day
    });

    return { token, user };
  }
  @Get("verify-email")
  async verifyEmail(
    @Query("email") email: string,
    @Query("token") token: string,
  ) {
    return this.authService.verifyEmailOtp(email, token);
  }

  @Post("resend-verification")
  async resendVerification(@Body() body: { email: string }) {
    return this.authService.resendVerification(body.email);
  }
  @Post("start-registration")
  async startRegistration(@Body() body: { name: string; email: string }) {
    return this.authService.startRegistration(body.name, body.email);
  }
  @Post("set-password")
  async setPassword(
    @Body() body: { userId: string; token: string; password: string },
  ) {
    return this.authService.setPassword(body.userId, body.token, body.password);
  }
  @Get("user-status")
  async getUserStatus(@Query("email") email: string) {
    if (!email) {
      throw new BadRequestException("Email is required");
    }

    const userStatus = await this.authService.getUserStatus(email);

    return {
      success: true,
      data: userStatus,
    };
  }
  @Post("forgot-password")
  async forgotPassword(@Body() body: { email: string }) {
      console.log("🔥 Forgot password endpoint HIT");

    return this.authService.forgotPassword(body.email);
  }



  @Post("reset-password")
  async resetPassword(@Body() body: { token: string; password: string }) {
    return this.authService.resetPassword(body.token, body.password);
  }

@Post("logout")
async logout(@Res({ passthrough: true }) res: Response) {
  res.clearCookie("admin_sysctsInc_token");

  return {
    success: true,
    message: "Logged out successfully",
  };
}

  @Post("change-password")
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @Body() body: { oldPassword: string; newPassword: string },
    @Req() req: any,
  ) {
    console.log(req.user); // should now show { id: 150, role: 'user', ... }
    return this.authService.changePassword(
      req.user.userId,
      body.oldPassword,
      body.newPassword,
    );
  }
}
