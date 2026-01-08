import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from "typeorm";
import { Role } from "../../roles/entities/role.entity";

@Entity("users")
export class User {
  @PrimaryGeneratedColumn()
  id?: number;

  @Column({ name: 'full_name' })
  fullName?: string;

  @Column({ unique: true })
  email?: string;

  @Column({ nullable: true, unique: true })
  mobile?: string;

  @Column({ name: 'password_hash', nullable: true })
  passwordHash?: string;

  @Column({ name: 'role_id', nullable: true })
  roleId?: number;

  @ManyToOne(() => Role, { nullable: true })
  @JoinColumn({ name: 'role_id' })
  role?: Role;

  @Column({ name: 'legacy_user_flag', default: false })
  legacyUserFlag?: boolean;

  @Column({ name: 'registration_source', nullable: true })
  registrationSource?: string;

  @Column({ name: 'mobile_verified', default: false })
  mobileVerified?: boolean;

  @Column({ name: 'pan_number', nullable: true })
  panNumber?: string;

  @Column({ name: 'device_id', nullable: true })
  deviceId?: string;

  @Column({ name: 'last_login_at', nullable: true })
  lastLoginAt?: Date;

  @Column({ name: 'login_count', default: 0 })
  loginCount?: number;

  @Column({ name: 'email_verified', default: false })
  emailVerified?: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt?: Date;
}