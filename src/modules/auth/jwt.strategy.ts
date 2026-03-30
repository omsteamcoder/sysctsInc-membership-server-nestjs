import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET environment variable is not defined");
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false, // ✅ ensure token expiry is checked
      secretOrKey: process.env.JWT_SECRET,
    });
  }

  async validate(payload: any) {
    // 🔍 Debug (optional - remove in production)
    console.log("JWT payload:", payload);

    // ✅ STANDARDIZED USER OBJECT (IMPORTANT)
    return {
      userId: payload.id,   // 🔥 key fix
      role: payload.role,
    };
  }
}