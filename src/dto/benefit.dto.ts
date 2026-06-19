import { BenefitType, CabinClass, AirlineAlliance } from "../config/constants";

export interface FlightDetails {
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
}

export interface CardDetails {
  cardNumber: string;
  cardHolderName: string;
  cardBrand: string;
  cardLevel: string;
  cardIssuer: string;
  expiryDate: Date;
}

export interface UserProfile {
  userId: string;
  membershipLevel?: string;
  airlineAllianceStatus?: Record<AirlineAlliance, string>;
  cards: CardDetails[];
}

export interface BenefitEligibilityCheckRequest {
  userId: string;
  loungeId: string;
  timeSlotId: string;
  flightDetails?: FlightDetails;
  cardDetails?: CardDetails;
  companionCount: number;
  childCount: number;
  childAges: number[];
}

export interface BenefitResult {
  eligible: boolean;
  benefitType: BenefitType;
  benefitRuleId: string;
  benefitAccountId?: string;
  priority: number;
  maxCompanions: number;
  maxFreeChildren: number;
  stackable: boolean;
  requiresVerification: boolean;
  remainingUses: number;
  conditions?: Record<string, any>;
}

export interface BenefitStackResult {
  primaryBenefit: BenefitResult;
  secondaryBenefits: BenefitResult[];
  totalBenefits: number;
  totalCompanionsAllowed: number;
  totalChildrenAllowed: number;
  totalValue: number;
  warnings: string[];
}

export interface BenefitDeductRequest {
  benefitAccountId: string;
  userId: string;
  usageCount: number;
  companionCount: number;
  childCount: number;
}

export interface BenefitDeductResult {
  success: boolean;
  beforeBalance: number;
  afterBalance: number;
  deducted: number;
}
