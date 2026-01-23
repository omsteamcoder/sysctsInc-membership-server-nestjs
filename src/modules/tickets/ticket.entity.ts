import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../users/user.entity';

@Entity('tickets')
export class Ticket {
  @PrimaryGeneratedColumn()
  id?: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ name: 'user_id' })
  user_id?: number;

  @Column({ type: 'varchar', length: 255, nullable: false })
  subject?: string;

  @Column({ type: 'text' })
  description?: string;

  @Column({ type: 'varchar', length: 50 })
  category?: string;

  @Column({ type: 'varchar', length: 20, default: 'OPEN' })
  status?: string;

  @Column({ type: 'varchar', length: 20, default: 'NORMAL' })
  priority?: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'assigned_admin' })
  assigned_admin_user?: User;

  @Column({ name: 'assigned_admin', nullable: true })
  assigned_admin?: number;

  @CreateDateColumn({ name: 'created_at' })
  created_at?: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updated_at?: Date;
}