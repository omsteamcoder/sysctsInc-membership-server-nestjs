import { Injectable, CanActivate, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.get<string[]>(
      "roles",
      context.getHandler(),
    );
    if (!requiredRoles) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user || !user.userId || !user.role) {
      return false;
    }

    // Check if user's role is in required roles
    if (requiredRoles.includes(user.role)) {
      return true;
    }

    // Check for admin override
    if (user.role === "admin") {
      return true;
    }

    // Check dynamic permissions from role
    try {
      const cacheKey = `role_permissions:${user.role}`;
      let permissions = await this.cache.get(cacheKey);

      if (!permissions) {
        const roleData = await this.db.query(
          `SELECT permissions FROM roles WHERE name = $1`,
          [user.role],
        );

        if (roleData.rows[0]) {
          permissions = roleData.rows[0].permissions;
          await this.cache.set(cacheKey, permissions, 300); // Cache for 5 minutes
        }
      }

      if (permissions) {
        const [module, action] = this.getModuleAndAction(request);
        if (permissions[module] && permissions[module].includes(action)) {
          return true;
        }
      }
    } catch (error) {
      console.error("Error checking permissions:", error);
    }

    return false;
  }

  private getModuleAndAction(request: any): [string, string] {
    const path = request.route.path;
    const method = request.method.toLowerCase();

    let module = "profile";

    if (path.includes("tickets")) module = "tickets";
    else if (path.includes("roles")) module = "roles";
    else if (path.includes("users")) module = "users";

    // 🔥 SPECIAL CASES (business actions)
    if (path.includes("change-password")) {
      return ["profile", "update"];
    }

    // CRUD fallback
    let action = "read";
    if (method === "post") action = "create";
    else if (method === "put" || method === "patch") action = "update";
    else if (method === "delete") action = "delete";

    return [module, action];
  }
}
