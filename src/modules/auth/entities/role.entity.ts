import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('roles')
export class Role {
  @PrimaryGeneratedColumn()
  id?: number;

  @Column({ unique: true })
  name?: string; // ADMIN / SUPPORT_AGENT / CUSTOM_ROLE

  @Column({ nullable: true })
  description?: string;

  @CreateDateColumn()
  createdAt?: Date;

  @UpdateDateColumn()
  updatedAt?: Date;
}
