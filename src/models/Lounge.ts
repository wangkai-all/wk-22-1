import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany } from "typeorm";
import { TimeSlot } from "./TimeSlot";
import { BenefitRule } from "./BenefitRule";

@Entity()
export class Lounge {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  name: string;

  @Column()
  code: string;

  @Column()
  airport: string;

  @Column()
  terminal: string;

  @Column({ type: "simple-json", nullable: true })
  location: {
    gate: string;
    area: string;
  };

  @Column({ default: true })
  isActive: boolean;

  @Column({ type: "simple-json" })
  operatingHours: {
    open: string;
    close: string;
  };

  @Column({ default: 100 })
  maxCapacity: number;

  @Column({ type: "simple-array", nullable: true })
  facilities: string[];

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  defaultPrice: number;

  @Column({ type: "simple-json", nullable: true })
  childPolicy: {
    freeAgeLimit: number;
    freeChildCount: number;
    childPrice: number;
  };

  @Column({ type: "simple-json", nullable: true })
  companionPolicy: {
    maxCount: number;
    pricePerPerson: number;
  };

  @OneToMany(() => TimeSlot, (timeSlot) => timeSlot.lounge)
  timeSlots: TimeSlot[];

  @OneToMany(() => BenefitRule, (rule) => rule.lounge)
  benefitRules: BenefitRule[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
