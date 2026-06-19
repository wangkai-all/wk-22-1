import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, OneToMany, Index } from "typeorm";
import { Lounge } from "./Lounge";
import { Booking } from "./Booking";
import { WaitlistEntry } from "./WaitlistEntry";

@Entity()
@Index(["loungeId", "date", "startTime", "endTime"], { unique: true })
export class TimeSlot {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  loungeId: string;

  @Column({ type: "date" })
  date: string;

  @Column({ type: "datetime" })
  startTime: Date;

  @Column({ type: "datetime" })
  endTime: Date;

  @Column({ default: 100 })
  totalCapacity: number;

  @Column({ default: 0 })
  reservedCount: number;

  @Column({ default: 0 })
  checkedInCount: number;

  @Column({ default: 0 })
  waitlistCount: number;

  @Column({ default: 0 })
  noShowCount: number;

  @Column({ default: 10 })
  maxWaitlistSize: number;

  @Column({ type: "decimal", precision: 5, scale: 2, default: 0.1 })
  overbookingThreshold: number;

  @Column({ default: true })
  isActive: boolean;

  @Column({ type: "simple-json", nullable: true })
  restrictions: {
    allowWalkIn: boolean;
    allowAdvanceBooking: boolean;
    minBookingHours: number;
  };

  @ManyToOne(() => Lounge, (lounge) => lounge.timeSlots)
  lounge: Lounge;

  @OneToMany(() => Booking, (booking) => booking.timeSlot)
  bookings: Booking[];

  @OneToMany(() => WaitlistEntry, (entry) => entry.timeSlot)
  waitlistEntries: WaitlistEntry[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
