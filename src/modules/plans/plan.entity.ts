import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('plans')
export class plan {
  @PrimaryGeneratedColumn()
  id?: number;

  @Column({ type: 'varchar', length: 100, nullable: false })
  name?: string;

  @Column({ type: 'varchar', length: 50, nullable: false })
  type?: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: false })
  price?: number;

  @Column({ type: 'int', nullable: false })
  validity_months?: number;

  @Column({ type: 'boolean', default: true })
  is_active?: boolean;

  @CreateDateColumn({ name: 'created_at' })
  created_at?: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updated_at?: Date;
}