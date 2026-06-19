import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from "typeorm";
import { BenefitType } from "../config/constants";

@Entity()
@Index(["settlementDate", "loungeId", "benefitType"])
export class SettlementRecord {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "date" })
  settlementDate: string;

  @Column()
  loungeId: string;

  @Column()
  loungeName: string;

  @Column({ type: "simple-enum", enum: BenefitType })
  benefitType: BenefitType;

  @Column({ nullable: true })
  bookingId: string;

  @Column({ nullable: true })
  verificationId: string;

  @Column()
  transactionType: string;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  amount: number;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  cost: number;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  revenue: number;

  @Column({ default: 1 })
  guestCount: number;

  @Column({ nullable: true })
  airlineCode: string;

  @Column({ nullable: true })
  cardIssuer: string;

  @Column({ default: "pending" })
  settlementStatus: string;

  @Column({ type: "simple-json", nullable: true })
  breakdown: Array<{
    description: string;
    amount: number;
    type: string;
  }>;

  @Column({ type: "simple-json", nullable: true })
  reconciliation: {
    matched: boolean;
    matchedTransactionId?: string;
    discrepancies?: string[];
  };

  @Column({ type: "simple-json", nullable: true })
  metadata: Record<string, any>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
