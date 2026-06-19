import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, OneToMany } from "typeorm";
import { BenefitType, CabinClass, AirlineAlliance, PriorityLevel } from "../config/constants";
import { Lounge } from "./Lounge";
import { Booking } from "./Booking";

@Entity()
export class BenefitRule {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "simple-enum", enum: BenefitType })
  benefitType: BenefitType;

  @Column({ nullable: true })
  loungeId: string;

  @Column({ type: "simple-enum", enum: CabinClass, nullable: true })
  cabinClass: CabinClass;

  @Column({ type: "simple-enum", enum: AirlineAlliance, nullable: true })
  airlineAlliance: AirlineAlliance;

  @Column({ nullable: true })
  airlineCode: string;

  @Column({ nullable: true })
  cardIssuer: string;

  @Column({ nullable: true })
  cardLevel: string;

  @Column({ nullable: true })
  cardBrand: string;

  @Column({ default: 1 })
  maxUsageLimit: number;

  @Column({ default: 1 })
  maxUsagePerMonth: number;

  @Column({ default: 0 })
  maxCompanions: number;

  @Column({ default: 0 })
  maxFreeChildren: number;

  @Column({ type: "decimal", precision: 5, scale: 1, default: 1 })
  priority: PriorityLevel;

  @Column({ default: true })
  stackable: boolean;

  @Column({ default: false })
  requiresVerification: boolean;

  @Column({ type: "simple-json", nullable: true })
  validity: {
    startDate?: Date;
    endDate?: Date;
    daysOfWeek?: number[];
  };

  @Column({ type: "simple-json", nullable: true })
  conditions: Record<string, any>;

  @ManyToOne(() => Lounge, (lounge) => lounge.benefitRules, { nullable: true })
  lounge: Lounge;

  @OneToMany(() => Booking, (booking) => booking.benefitRule)
  bookings: Booking[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
