import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../users/user.entity';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn()
  id?: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'admin_id' })
  admin?: User;

  @Column({ name: 'admin_id' })
  admin_id?: number;

  @Column({ type: 'text' })
  action?: string;

  @Column({ name: 'target_user_id', nullable: true })
  target_user_id?: number;

  @Column({ type: 'jsonb', default: {} })
  details: any;

  @CreateDateColumn({ name: 'created_at' })
  created_at?: Date;
}