import { BookingStatus, BenefitType, CabinClass, AirlineAlliance } from "../config/constants";

export interface CreateBookingRequest {
  userId: string;
  loungeId: string;
  timeSlotId: string;
  flightDetails?: {
    pnr: string;
    firstName: string;
    lastName: string;
    flightNumber: string;
    airlineCode: string;
    alliance: AirlineAlliance;
    cabinClass: CabinClass;
    departureAirport: string;
    arrivalAirport: string;
    departureTime: Date;
    arrivalTime: Date;
    segments?: Array<{
      flightNumber: string;
      departureAirport: string;
      arrivalAirport: string;
      departureTime: Date;
      arrivalTime: Date;
      cabinClass: CabinClass;
    }>;
    passengerCount: number;
  };
  cardDetails?: {
    cardNumber: string;
    cardHolderName: string;
    cardBrand: string;
    cardLevel: string;
    cardIssuer: string;
    expiryDate: Date;
  };
  benefitType?: BenefitType;
  companionCount: number;
  childCount: number;
  childAges: number[];
  companions: Array<{
    firstName: string;
    lastName: string;
    dateOfBirth?: Date;
    isChild: boolean;
  }>;
  useWaitlist: boolean;
}

export interface CreateBookingResponse {
  bookingId: string;
  bookingNumber: string;
  status: BookingStatus;
  waitlistPosition?: number;
  expiresAt?: Date;
  totalAmount: number;
  warnings: string[];
  benefitUsed: {
    type: BenefitType;
    ruleId: string;
    accountId?: string;
    remainingUses?: number;
  };
}

export interface PNRValidationRequest {
  pnr: string;
  lastName: string;
  firstName?: string;
}

export interface PNRValidationResult {
  valid: boolean;
  verified: boolean;
  flightDetails?: {
    flightNumber: string;
    airlineCode: string;
    cabinClass: CabinClass;
    departureAirport: string;
    arrivalAirport: string;
    departureTime: Date;
    arrivalTime: Date;
  };
  passengerDetails?: Array<{
    firstName: string;
    lastName: string;
    dateOfBirth?: Date;
  }>;
  conflictDetected?: {
    type: "same_day_multi_segment" | "duplicate_booking" | "time_overlap";
    existingBookingId?: string;
    message: string;
  };
  errors?: string[];
}

export interface CancelBookingRequest {
  bookingId: string;
  userId: string;
  reason?: string;
}

export interface BookingDetailResponse {
  id: string;
  bookingNumber: string;
  status: BookingStatus;
  lounge: {
    id: string;
    name: string;
    airport: string;
    terminal: string;
  };
  timeSlot: {
    id: string;
    startTime: Date;
    endTime: Date;
  };
  flightInfo?: {
    pnr: string;
    flightNumber: string;
    departureTime: Date;
    cabinClass: CabinClass;
  };
  benefit: {
    type: BenefitType;
    ruleId: string;
    accountId?: string;
  };
  guests: {
    primary: number;
    companions: number;
    children: number;
    total: number;
  };
  pricing: {
    totalAmount: number;
    paidAmount: number;
    pointsUsed: number;
  };
  timing: {
    createdAt: Date;
    confirmedAt?: Date;
    cancelledAt?: Date;
    expiresAt?: Date;
  };
  waitlist?: {
    position: number;
    expiresAt: Date;
  };
  companions: Array<{
    id: string;
    firstName: string;
    lastName: string;
    isChild: boolean;
    isCheckedIn: boolean;
  }>;
}

export interface FlightConflict {
  type: "same_day" | "overlap" | "too_close";
  severity: "warning" | "error";
  existingBookingId: string;
  existingFlightNumber: string;
  existingDepartureTime: Date;
  newFlightNumber: string;
  newDepartureTime: Date;
  gapHours: number;
  message: string;
  canOverride: boolean;
}

export interface SameDayFlightCheckRequest {
  userId: string;
  loungeId: string;
  date: string;
  departureTime: Date;
  arrivalTime: Date;
  flightNumber: string;
}

export interface SameDayFlightCheckResult {
  conflicts: FlightConflict[];
  canProceed: boolean;
  recommendedTimeSlot?: {
    id: string;
    startTime: Date;
    endTime: Date;
  };
  messages: string[];
}
