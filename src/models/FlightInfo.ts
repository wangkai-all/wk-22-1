import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from "typeorm";
import { CabinClass, AirlineAlliance } from "../config/constants";

@Entity()
@Index(["pnr", "lastName"], { unique: true })
export class FlightInfo {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  pnr: string;

  @Column({ nullable: true })
  firstName: string;

  @Column()
  lastName: string;

  @Column()
  flightNumber: string;

  @Column()
  airlineCode: string;

  @Column({ type: "simple-enum", enum: AirlineAlliance, default: AirlineAlliance.NONE })
  alliance: AirlineAlliance;

  @Column({ type: "simple-enum", enum: CabinClass })
  cabinClass: CabinClass;

  @Column()
  departureAirport: string;

  @Column()
  arrivalAirport: string;

  @Column({ type: "datetime" })
  departureTime: Date;

  @Column({ type: "datetime" })
  arrivalTime: Date;

  @Column({ type: "simple-json", nullable: true })
  segments: Array<{
    flightNumber: string;
    departureAirport: string;
    arrivalAirport: string;
    departureTime: Date;
    arrivalTime: Date;
    cabinClass: CabinClass;
  }>;

  @Column({ default: false })
  isVerified: boolean;

  @Column({ type: "datetime", nullable: true })
  verifiedAt: Date;

  @Column({ type: "simple-json", nullable: true })
  verificationDetails: Record<string, any>;

  @Column({ default: 1 })
  passengerCount: number;

  @Column({ type: "simple-json", nullable: true })
  passengers: Array<{
    firstName: string;
    lastName: string;
    dateOfBirth?: Date;
    isChild?: boolean;
  }>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
