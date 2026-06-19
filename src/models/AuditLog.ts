import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from "typeorm";

@Entity()
@Index(["eventType", "entityId"])
export class AuditLog {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  eventType: string;

  @Column({ nullable: true })
  entityId: string;

  @Column({ nullable: true })
  entityType: string;

  @Column({ nullable: true })
  userId: string;

  @Column({ type: "simple-json" })
  oldValue: Record<string, any>;

  @Column({ type: "simple-json" })
  newValue: Record<string, any>;

  @Column({ type: "simple-json", nullable: true })
  metadata: Record<string, any>;

  @CreateDateColumn()
  timestamp: Date;
}
