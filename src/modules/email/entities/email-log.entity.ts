import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from "typeorm";

@Entity()
export class EmailLog {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  email!: string;

  @Column({ nullable: true })
  templateId?: string;

  @Column()
  status!: "sent" | "failed";

  @Column({ nullable: true })
  error?: string;

  @CreateDateColumn()
  createdAt!: Date;
}