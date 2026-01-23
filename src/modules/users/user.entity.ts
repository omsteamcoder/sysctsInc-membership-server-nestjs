import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id?: number;

  @Column({ type: 'varchar', length: 255, nullable: false })
  name?: string;

  @Column({ type: 'varchar', length: 255, nullable: false, unique: true })
  email?: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  mobile?: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255, nullable: false })
  password_hash?: string;

  @Column({ name: 'role_id', type: 'int', default: 4 })
  role_id?: number;

  @Column({ name: 'legacy_user_flag', type: 'boolean', default: false })
  legacy_user_flag?: boolean;

  @Column({ name: 'referral_code', type: 'varchar', length: 50, nullable: true })
  referral_code?: string;

  @Column({ name: 'individual_no', type: 'varchar', length: 50, unique: true })
  individual_no?: string;


  @CreateDateColumn({ name: 'created_at' })
  created_at?: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updated_at?: Date;
}