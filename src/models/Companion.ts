import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne } from "typeorm";
import { Booking } from "./Booking";

@Entity()
export class Companion {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  bookingId: string;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column({ type: "date", nullable: true })
  dateOfBirth: Date;

  @Column({ default: false })
  isChild: boolean;

  @Column({ default: false })
  isCheckedIn: boolean;

  @Column({ type: "datetime", nullable: true })
  checkedInAt: Date;

  @Column({ type: "simple-json", nullable: true })
  idDocument: {
    type: string;
    number: string;
    expiryDate?: Date;
  };

  @Column({ type: "simple-json", nullable: true })
  metadata: Record<string, any>;

  @ManyToOne(() => Booking, (booking) => booking.companions)
  booking: Booking;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
