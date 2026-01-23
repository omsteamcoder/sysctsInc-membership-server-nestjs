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
import { plan } from '../plans/plan.entity';

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn()
  id?: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ name: 'user_id' })
  user_id?: number;

  @ManyToOne(() => plan)
  @JoinColumn({ name: 'plan_id' })
  plan?: plan;

  @Column({ name: 'plan_id' })
  plan_id?: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount?: number;

  @Column({ type: 'varchar', length: 50 })
  payment_method?: string;

  @Column({ type: 'varchar', length: 20, default: 'PENDING' })
  status?: string;

  @Column({ type: 'text', nullable: true })
  invoice_link?: string;

  @CreateDateColumn({ name: 'created_at' })
  created_at?: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updated_at?: Date;
}