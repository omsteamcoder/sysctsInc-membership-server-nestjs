import {
  Injectable,
  Logger,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService
  ) {}

  async getAll(query: { name?: string } = {}) {
    const cacheKey = `roles:${JSON.stringify(query)}`;
    
    try {
      const cached = await this.cache.get(cacheKey);
      if (cached) {
        this.logger.debug(`Cache HIT for ${cacheKey}`);
        return cached;
      }

      let sql = `SELECT * FROM roles WHERE 1=1`;
      const params: any[] = [];
      let paramCount = 1;

      if (query.name) {
        sql += ` AND name = $${paramCount}`;
        params.push(query.name);
        paramCount++;
      }

      sql += ` ORDER BY id ASC`;

      const res = await this.db.query(sql, params);
      
      // Cache results
      await this.cache.set(cacheKey, res.rows, 300); // 5 minutes
      
      return res.rows;
    } catch (error) {
      this.logger.error("Error in Roles.getAll():", error);
      throw error;
    }
  }

  async getById(id: number) {
    const cacheKey = `role:${id}`;
    
    try {
      const cached = await this.cache.get(cacheKey);
      if (cached) {
        this.logger.debug(`Cache HIT for ${cacheKey}`);
        return cached;
      }

      const res = await this.db.query(
        `SELECT * FROM roles WHERE id = $1`,
        [id]
      );

      if (!res.rows[0]) {
        throw new NotFoundException(`Role with ID ${id} not found`);
      }

      await this.cache.set(cacheKey, res.rows[0], 300);
      return res.rows[0];
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logger.error(`Error in Roles.getById(${id}):`, error);
      throw error;
    }
  }

  async create(data: {
    name: string;
    description?: string;
    permissions: any;
  }) {
    try {
      // Check if role name already exists
      const existing = await this.db.query(
        `SELECT 1 FROM roles WHERE name = $1`,
        [data.name]
      );

      if (existing.rows.length > 0) {
        throw new ConflictException(`Role '${data.name}' already exists`);
      }

      // Validate permissions JSON
      let permissionsJson = data.permissions;
      if (typeof permissionsJson === 'string') {
        try {
          permissionsJson = JSON.parse(permissionsJson);
        } catch {
          throw new BadRequestException("Invalid permissions JSON format");
        }
      }

      const res = await this.db.query(
        `INSERT INTO roles (name, description, permissions, created_at)
         VALUES ($1, $2, $3, NOW())
         RETURNING *`,
        [data.name, data.description || '', permissionsJson]
      );

      // Invalidate cache
      await this.cache.del('roles:all');
      await this.cache.del(`roles:{"name":"${data.name}"}`);

      this.logger.log(`Role '${data.name}' created successfully`);
      return res.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException(`Role '${data.name}' already exists`);
      }
      this.logger.error("Error in Roles.create():", error);
      throw error;
    }
  }

  async update(id: number, data: {
    name?: string;
    description?: string;
    permissions?: any;
  }) {
    try {
      // Check if role exists
      const roleCheck = await this.db.query(
        `SELECT id, name FROM roles WHERE id = $1`,
        [id]
      );

      if (roleCheck.rows.length === 0) {
        throw new NotFoundException(`Role with ID ${id} not found`);
      }

      const updates: string[] = [];
      const params: any[] = [];
      let i = 1;

      if (data.name) {
        // Check if new name already exists
        const nameCheck = await this.db.query(
          `SELECT 1 FROM roles WHERE name = $1 AND id != $2`,
          [data.name, id]
        );

        if (nameCheck.rows.length > 0) {
          throw new ConflictException(`Role '${data.name}' already exists`);
        }

        updates.push(`name=$${i++}`);
        params.push(data.name);
      }

      if (data.description !== undefined) {
        updates.push(`description=$${i++}`);
        params.push(data.description);
      }

      if (data.permissions !== undefined) {
        let permissionsJson = data.permissions;
        if (typeof permissionsJson === 'string') {
          try {
            permissionsJson = JSON.parse(permissionsJson);
          } catch {
            throw new BadRequestException("Invalid permissions JSON format");
          }
        }
        updates.push(`permissions=$${i++}`);
        params.push(permissionsJson);
      }

      if (updates.length === 0) {
        throw new BadRequestException("No fields to update");
      }

      params.push(id);

      const res = await this.db.query(
        `UPDATE roles SET ${updates.join(", ")}, updated_at = NOW()
         WHERE id = $${i}
         RETURNING *`,
        params
      );

      // Invalidate cache
      await Promise.all([
        this.cache.del(`role:${id}`),
        this.cache.del('roles:all'),
        this.cache.delPattern('roles:*'), // Clear all role cache patterns
      ]);

      this.logger.log(`Role ID ${id} updated successfully`);
      return res.rows[0];
    } catch (error: any) {
      if (error.code === "23505") {
        throw new ConflictException(`Role name already exists`);
      }
      this.logger.error(`Error in Roles.update(${id}):`, error);
      throw error;
    }
  }

  async delete(id: number) {
    try {
      // Check if role exists
      const roleCheck = await this.db.query(
        `SELECT name FROM roles WHERE id = $1`,
        [id]
      );

      if (roleCheck.rows.length === 0) {
        throw new NotFoundException(`Role with ID ${id} not found`);
      }

      const roleName = roleCheck.rows[0].name;

      // Check if role is assigned to any users
      const usersCheck = await this.db.query(
        `SELECT COUNT(*) as user_count FROM users WHERE role_id = $1`,
        [id]
      );

      const userCount = parseInt(usersCheck.rows[0].user_count, 10);
      if (userCount > 0) {
        throw new BadRequestException(
          `Cannot delete role '${roleName}' as it is assigned to ${userCount} user(s)`
        );
      }

      // Prevent deletion of default roles
      const defaultRoles = ['admin', 'ticket_handler', 'user', 'old_user'];
      if (defaultRoles.includes(roleName)) {
        throw new BadRequestException(`Cannot delete default role '${roleName}'`);
      }

      await this.db.query(`DELETE FROM roles WHERE id = $1`, [id]);

      // Invalidate cache
      await Promise.all([
        this.cache.del(`role:${id}`),
        this.cache.del('roles:all'),
        this.cache.delPattern('roles:*'),
      ]);

      this.logger.log(`Role '${roleName}' (ID: ${id}) deleted successfully`);
      return { deleted: true, role_name: roleName };
    } catch (error) {
      this.logger.error(`Error in Roles.delete(${id}):`, error);
      throw error;
    }
  }
}