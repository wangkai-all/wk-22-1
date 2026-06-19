import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany, Index } from "typeorm";
import { BenefitType } from "../config/constants";
import { Booking } from "./Booking";
import { Verification } from "./Verification";

@Entity()
@Index(["userId", "benefitType", "cardNumber"], { unique: true })
export class BenefitAccount {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  userId: string;

  @Column({ type: "simple-enum", enum: BenefitType })
  benefitType: BenefitType;

  @Column({ nullable: true })
  benefitRuleId: string;

  @Column({ nullable: true })
  cardNumber: string;

  @Column({ nullable: true })
  cardHolderName: string;

  @Column({ nullable: true })
  airlineAlliance: string;

  @Column({ nullable: true })
  airlineCode: string;

  @Column({ default: 0 })
  totalUsage: number;

  @Column({ default: 0 })
  monthlyUsage: number;

  @Column({ default: -1 })
  remainingUses: number;

  @Column({ type: "datetime", nullable: true })
  lastUsedAt: Date;

  @Column({ type: "simple-json", nullable: true })
  metadata: Record<string, any>;

  @Column({ default: true })
  isActive: boolean;

  @Column({ type: "simple-json", nullable: true })
  validity: {
    startDate?: Date;
    endDate?: Date;
  };

  @OneToMany(() => Booking, (booking) => booking.benefitAccount)
  bookings: Booking[];

  @OneToMany(() => Verification, (verification) => verification.benefitAccount)
  verifications: Verification[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
