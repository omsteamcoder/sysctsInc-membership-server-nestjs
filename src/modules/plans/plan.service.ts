import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PostgresService } from '../../db/postgres.service';
import { RedisCacheService } from '../../common/redis-cache.service';

@Injectable()
export class plansService {
  private readonly logger = new Logger(plansService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
  ) {}

  async create(data: {
    name: string;
    type: string;
    price: number;
    validity_months: number;
    is_active?: boolean;
  }) {
    const query = `
      INSERT INTO plans (name, type, price, validity_months, is_active, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
      RETURNING *
    `;

    try {
      const result = await this.db.query(query, [
        data.name,
        data.type,
        data.price,
        data.validity_months,
        data.is_active !== undefined ? data.is_active : true,
      ]);

      // Invalidate cache
      await Promise.all([
        this.cache.del('plans:all'),
        this.cache.del('plans:active'),
      ]);

      this.logger.log(`plan created: ${result.rows[0].name} (ID: ${result.rows[0].id})`);
      return result.rows[0];
    } catch (error: any) {
      if (error.code === '23505') { // Unique violation
        throw new ConflictException('plan name already exists');
      }
      this.logger.error('Error creating plan:', error);
      throw error;
    }
  }

  async findAll(activeOnly = false) {
    const cacheKey = activeOnly ? 'plans:active' : 'plans:all';
    
    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    let query = 'SELECT * FROM plans';
    if (activeOnly) {
      query += ' WHERE is_active = true';
    }
    query += ' ORDER BY created_at DESC';

    const result = await this.db.query(query);
    
    // Cache for 5 minutes
    await this.cache.set(cacheKey, result.rows, 300);
    
    return result.rows;
  }

  async findOne(id: number) {
    const cacheKey = `plan:${id}`;
    
    const cached = await this.cache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Cache HIT for ${cacheKey}`);
      return cached;
    }

    const result = await this.db.query(
      'SELECT * FROM plans WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(`plan with ID ${id} not found`);
    }

    await this.cache.set(cacheKey, result.rows[0], 300);
    
    return result.rows[0];
  }

  async update(id: number, data: {
    name?: string;
    type?: string;
    price?: number;
    validity_months?: number;
    is_active?: boolean;
  }) {
    // First check if plan exists
    await this.findOne(id);

    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (data.name !== undefined) {
      updates.push(`name = $${paramCount}`);
      values.push(data.name);
      paramCount++;
    }

    if (data.type !== undefined) {
      updates.push(`type = $${paramCount}`);
      values.push(data.type);
      paramCount++;
    }

    if (data.price !== undefined) {
      updates.push(`price = $${paramCount}`);
      values.push(data.price);
      paramCount++;
    }

    if (data.validity_months !== undefined) {
      updates.push(`validity_months = $${paramCount}`);
      values.push(data.validity_months);
      paramCount++;
    }

    if (data.is_active !== undefined) {
      updates.push(`is_active = $${paramCount}`);
      values.push(data.is_active);
      paramCount++;
    }

    if (updates.length === 0) {
      throw new Error('No fields to update');
    }

    updates.push('updated_at = NOW()');

    const query = `
      UPDATE plans 
      SET ${updates.join(', ')}
      WHERE id = $${paramCount}
      RETURNING *
    `;
    values.push(id);

    try {
      const result = await this.db.query(query, values);

      // Invalidate cache
      await Promise.all([
        this.cache.del(`plan:${id}`),
        this.cache.del('plans:all'),
        this.cache.del('plans:active'),
      ]);

      this.logger.log(`plan updated: ${result.rows[0].name} (ID: ${id})`);
      return result.rows[0];
    } catch (error: any) {
      if (error.code === '23505') { // Unique violation
        throw new ConflictException('plan name already exists');
      }
      this.logger.error('Error updating plan:', error);
      throw error;
    }
  }

  async delete(id: number) {
    // First check if plan exists
    await this.findOne(id);

    // Check if plan is referenced in payments
    const paymentsCheck = await this.db.query(
      'SELECT COUNT(*) as count FROM payments WHERE plan_id = $1',
      [id]
    );

    if (parseInt(paymentsCheck.rows[0].count, 10) > 0) {
      throw new ConflictException('Cannot delete plan that has associated payments');
    }

    const result = await this.db.query(
      'DELETE FROM plans WHERE id = $1 RETURNING id, name',
      [id]
    );

    // Invalidate cache
    await Promise.all([
      this.cache.del(`plan:${id}`),
      this.cache.del('plans:all'),
      this.cache.del('plans:active'),
    ]);

    this.logger.log(`plan deleted: ${result.rows[0].name} (ID: ${id})`);
    return result.rows[0];
  }

  async toggleActive(id: number) {
    const planData = await this.findOne(id);
    
    const result = await this.db.query(
      `UPDATE plans 
       SET is_active = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [!planData.is_active, id]
    );

    // Invalidate cache
    await Promise.all([
      this.cache.del(`plan:${id}`),
      this.cache.del('plans:all'),
      this.cache.del('plans:active'),
    ]);

    this.logger.log(`plan ${result.rows[0].name} active status toggled to: ${result.rows[0].is_active}`);
    return result.rows[0];
  }
}