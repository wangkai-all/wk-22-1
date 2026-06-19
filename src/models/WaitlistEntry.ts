import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, Index } from "typeorm";
import { BookingStatus } from "../config/constants";
import { TimeSlot } from "./TimeSlot";

@Entity()
@Index(["timeSlotId", "position"], { unique: true })
export class WaitlistEntry {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  timeSlotId: string;

  @Column()
  userId: string;

  @Column({ nullable: true })
  bookingId: string;

  @Column({ default: 1 })
  position: number;

  @Column({ default: 1 })
  guestCount: number;

  @Column({ default: 0 })
  priorityScore: number;

  @Column({ type: "simple-enum", enum: BookingStatus, default: BookingStatus.WAITLIST })
  status: BookingStatus;

  @Column({ type: "simple-json", nullable: true })
  priorityReasons: string[];

  @Column({ type: "datetime" })
  expiresAt: Date;

  @Column({ type: "datetime", nullable: true })
  notifiedAt: Date;

  @Column({ type: "datetime", nullable: true })
  promotedAt: Date;

  @Column({ type: "simple-json", nullable: true })
  promotionDetails: {
    reason: string;
    cancelledBookingId?: string;
  };

  @Column({ type: "simple-json", nullable: true })
  metadata: Record<string, any>;

  @ManyToOne(() => TimeSlot, (timeSlot) => timeSlot.waitlistEntries)
  timeSlot: TimeSlot;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
