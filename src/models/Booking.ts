import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, OneToMany, OneToOne, JoinColumn, Index } from "typeorm";
import { BookingStatus, BenefitType } from "../config/constants";
import { Lounge } from "./Lounge";
import { TimeSlot } from "./TimeSlot";
import { FlightInfo } from "./FlightInfo";
import { BenefitRule } from "./BenefitRule";
import { BenefitAccount } from "./BenefitAccount";
import { Companion } from "./Companion";
import { Verification } from "./Verification";
import { SettlementRecord } from "./SettlementRecord";

@Entity()
@Index(["userId", "timeSlotId"], { unique: true })
export class Booking {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  bookingNumber: string;

  @Column()
  userId: string;

  @Column({ nullable: true })
  loungeId: string;

  @Column({ nullable: true })
  timeSlotId: string;

  @Column({ nullable: true })
  flightInfoId: string;

  @Column({ nullable: true })
  benefitRuleId: string;

  @Column({ nullable: true })
  benefitAccountId: string;

  @Column({ type: "simple-enum", enum: BookingStatus, default: BookingStatus.PENDING })
  status: BookingStatus;

  @Column({ type: "simple-enum", enum: BenefitType, nullable: true })
  benefitType: BenefitType;

  @Column({ default: 1 })
  guestCount: number;

  @Column({ default: 0 })
  companionCount: number;

  @Column({ default: 0 })
  childCount: number;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  totalAmount: number;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  paidAmount: number;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  pointsUsed: number;

  @Column({ type: "datetime" })
  startTime: Date;

  @Column({ type: "datetime" })
  endTime: Date;

  @Column({ type: "datetime", nullable: true })
  confirmedAt: Date;

  @Column({ type: "datetime", nullable: true })
  cancelledAt: Date;

  @Column({ type: "datetime", nullable: true })
  expiresAt: Date;

  @Column({ type: "datetime", nullable: true })
  waitlistExpiresAt: Date;

  @Column({ default: 0 })
  waitlistPosition: number;

  @Column({ type: "simple-json", nullable: true })
  priority: {
    level: number;
    reason: string;
  };

  @Column({ type: "simple-json", nullable: true })
  notes: string[];

  @Column({ type: "simple-json", nullable: true })
  metadata: Record<string, any>;

  @ManyToOne(() => Lounge)
  lounge: Lounge;

  @ManyToOne(() => TimeSlot, (timeSlot) => timeSlot.bookings)
  timeSlot: TimeSlot;

  @ManyToOne(() => FlightInfo, { nullable: true })
  flightInfo: FlightInfo;

  @ManyToOne(() => BenefitRule, { nullable: true })
  benefitRule: BenefitRule;

  @ManyToOne(() => BenefitAccount, { nullable: true })
  benefitAccount: BenefitAccount;

  @OneToMany(() => Companion, (companion) => companion.booking)
  companions: Companion[];

  @OneToOne(() => Verification, (verification) => verification.booking)
  verification: Verification;

  @OneToOne(() => SettlementRecord)
  @JoinColumn()
  settlement: SettlementRecord;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
