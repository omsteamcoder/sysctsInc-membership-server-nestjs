import { Injectable, CanActivate, ExecutionContext } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";

@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  handleRequest(err, user, info) {
    console.log("GUARD USER 👉", user);
    console.log("GUARD ERROR 👉", err);
    console.log("GUARD INFO 👉", info);
    return user;
  }
}
