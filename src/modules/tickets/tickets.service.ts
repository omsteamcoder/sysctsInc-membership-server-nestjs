import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Logger,
} from "@nestjs/common";
import { PostgresService } from "../../db/postgres.service";
import { RedisCacheService } from "../../common/redis-cache.service";
import { CreateTicketDto } from "./dto/create-ticket.dto";
import { UpdateTicketDto } from "./dto/update-ticket.dto";

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);

  constructor(
    private readonly db: PostgresService,
    private readonly cache: RedisCacheService,
  ) {}

  async create(data: CreateTicketDto & { attachments?: string[] }) {
    const query = `
    INSERT INTO tickets (user_id, subject, description, category, priority, status, attachments)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING *;
  `;
    const values = [
      data.user_id,
      data.subject,
      data.description,
      data.category || "General",
      data.priority || "NORMAL",
      "OPEN",
      data.attachments || [], // Save attachments array
    ];

    const result = await this.db.query(query, values);
    await this.cache.delPattern("tickets:*");
    return result.rows[0];
  }

  // Update addComment method:
  async addComment(
    ticketId: number,
    user: any,
    comment: string,
    attachments?: string[],
  ) {
    const ticket = await this.findOne(ticketId);

    const isAdmin = user.role === "admin";
    const isOwner = ticket.user_id === user.userId;
    const isAssignedAdmin = ticket.assigned_admin === user.userId;

    if (isAdmin && !ticket.assigned_admin) {
      await this.db.query(
        `UPDATE tickets SET assigned_admin = $1 WHERE id = $2`,
        [user.userId, ticketId],
      );
    }
    if (!isAdmin && !isOwner && !isAssignedAdmin) {
      throw new ForbiddenException("Not allowed to comment on this ticket");
    }

    const query = `
    INSERT INTO ticket_comments (ticket_id, user_id, comment, attachments)
    VALUES ($1, $2, $3, $4)
    RETURNING *;
  `;

    const result = await this.db.query(query, [
      ticketId,
      user.userId,
      comment,
      attachments || [], // Save attachments array
    ]);

    return result.rows[0];
  }
  async findAll(filters: any = {}) {
    const cacheKey = `tickets:all:${JSON.stringify(filters)}`;
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    let query = `SELECT * FROM tickets WHERE 1=1`;
    const params: any[] = [];

    if (filters.status) {
      params.push(filters.status);
      query += ` AND status = $${params.length}`;
    }
    if (filters.priority) {
      params.push(filters.priority);
      query += ` AND priority = $${params.length}`;
    }
    if (filters.user_id) {
      params.push(filters.user_id);
      query += ` AND user_id = $${params.length}`;
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      query += ` AND (subject ILIKE $${params.length} OR description ILIKE $${params.length})`;
    }

    query += ` ORDER BY created_at DESC`;
    const result = await this.db.query(query, params);
    await this.cache.set(cacheKey, result.rows, 300);
    return result.rows;
  }

  async findOne(id: number) {
    const result = await this.db.query("SELECT * FROM tickets WHERE id = $1", [
      id,
    ]);
    if (!result.rows[0]) throw new NotFoundException(`Ticket #${id} not found`);
    return result.rows[0];
  }

  async getByUserId(userId: number) {
    const result = await this.db.query(
      "SELECT * FROM tickets WHERE user_id = $1 ORDER BY created_at DESC",
      [userId],
    );
    return result.rows;
  }

  async update(id: number, data: UpdateTicketDto, user: any) {
    const ticket = await this.findOne(id);

    // Authorization logic
    if (user.role !== "admin" && ticket.user_id !== user.userId) {
      throw new ForbiddenException("Not authorized to update this ticket");
    }

    const updates: string[] = [];
    const values: any[] = [];

    // Dynamic SQL Builder
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) {
        values.push(value);
        updates.push(`${key} = $${values.length}`);
      }
    });

    if (updates.length === 0) return ticket;

    values.push(id);
    const query = `
      UPDATE tickets 
      SET ${updates.join(", ")}, updated_at = NOW() 
      WHERE id = $${values.length} 
      RETURNING *;
    `;

    const result = await this.db.query(query, values);
    await this.cache.delPattern("tickets:*");
    return result.rows[0];
  }

  async assignToAdmin(id: number, adminId: number) {
    const query = `UPDATE tickets SET assigned_admin = $1, updated_at = NOW() WHERE id = $2 RETURNING *`;
    const result = await this.db.query(query, [adminId, id]);
    await this.cache.delPattern("tickets:*");
    return result.rows[0];
  }

  async updateStatus(id: number, status: string) {
    const query = `UPDATE tickets SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`;
    const result = await this.db.query(query, [status, id]);
    await this.cache.delPattern("tickets:*");
    return result.rows[0];
  }

  async getStats() {
    const query = `
      SELECT 
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE status = 'OPEN') as open,
        COUNT(*) FILTER (WHERE status = 'IN_PROGRESS') as in_progress,
        COUNT(*) FILTER (WHERE status = 'CLOSED') as closed
      FROM tickets;
    `;
    const result = await this.db.query(query);
    return result.rows[0];
  }

  async getPriorityStats() {
    const query = `SELECT priority, COUNT(*) as count FROM tickets GROUP BY priority`;
    const result = await this.db.query(query);
    return result.rows;
  }

  async getComments(ticketId: number) {
    const query = `
    SELECT 
      c.*, 
      u.name as user_name,
      u.email as user_email
    FROM ticket_comments c
    JOIN users u ON c.user_id = u.id
    WHERE c.ticket_id = $1
    ORDER BY c.created_at ASC;
  `;
    const result = await this.db.query(query, [ticketId]);
    return result.rows;
  }
}
