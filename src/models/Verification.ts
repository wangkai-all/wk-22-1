import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, OneToOne } from "typeorm";
import { VerificationStatus, BenefitType } from "../config/constants";
import { Booking } from "./Booking";
import { BenefitAccount } from "./BenefitAccount";

@Entity()
export class Verification {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ nullable: true })
  bookingId: string;

  @Column({ nullable: true })
  benefitAccountId: string;

  @Column()
  verifierId: string;

  @Column({ type: "simple-enum", enum: VerificationStatus, default: VerificationStatus.PENDING })
  status: VerificationStatus;

  @Column({ type: "simple-enum", enum: BenefitType })
  benefitType: BenefitType;

  @Column()
  verificationMethod: string;

  @Column({ type: "datetime" })
  verificationTime: Date;

  @Column({ default: 1 })
  guestCount: number;

  @Column({ default: 0 })
  companionCount: number;

  @Column({ default: 0 })
  childCount: number;

  @Column({ default: 1 })
  benefitsDeducted: number;

  @Column({ type: "simple-json", nullable: true })
  verificationDetails: {
    pnrVerified?: boolean;
    cardVerified?: boolean;
    idVerified?: boolean;
    boardingPassVerified?: boolean;
    exceptions?: string[];
  };

  @Column({ type: "simple-json", nullable: true })
  benefitUsage: {
    accountId: string;
    type: BenefitType;
    usageCount: number;
    beforeBalance: number;
    afterBalance: number;
  };

  @Column({ type: "simple-json", nullable: true })
  loungeLocation: {
    airport: string;
    terminal: string;
    loungeId: string;
  };

  @Column({ type: "simple-json", nullable: true })
  metadata: Record<string, any>;

  @Column({ nullable: true })
  revocationReason: string;

  @Column({ type: "datetime", nullable: true })
  revokedAt: Date;

  @ManyToOne(() => Booking, { nullable: true })
  booking: Booking;

  @ManyToOne(() => BenefitAccount, { nullable: true })
  benefitAccount: BenefitAccount;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
