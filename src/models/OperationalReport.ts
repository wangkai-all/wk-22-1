import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from "typeorm";

@Entity()
@Index(["reportDate", "reportType"])
export class OperationalReport {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "date" })
  reportDate: string;

  @Column()
  reportType: string;

  @Column({ nullable: true })
  loungeId: string;

  @Column({ type: "simple-json" })
  metrics: Record<string, any>;

  @Column({ type: "simple-json", nullable: true })
  breakdowns: Record<string, any>;

  @Column({ type: "simple-json", nullable: true })
  trends: Record<string, any>;

  @Column({ type: "simple-json", nullable: true })
  insights: string[];

  @Column({ type: "simple-json", nullable: true })
  anomalies: Array<{
    metric: string;
    expected: number;
    actual: number;
    deviation: number;
    severity: string;
  }>;

  @Column({ default: "generated" })
  status: string;

  @Column({ type: "simple-json", nullable: true })
  metadata: Record<string, any>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
