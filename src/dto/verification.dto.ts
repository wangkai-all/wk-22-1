import { VerificationStatus, BenefitType } from "../config/constants";

export interface VerifyBookingRequest {
  bookingId: string;
  verifierId: string;
  verificationMethod: string;
  pnrVerified: boolean;
  cardVerified: boolean;
  idVerified: boolean;
  boardingPassVerified: boolean;
  guestCount: number;
  companionCount: number;
  childCount: number;
  benefitAccountId?: string;
  benefitType?: BenefitType;
  exceptions?: string[];
}

export interface VerifyBookingResponse {
  verificationId: string;
  status: VerificationStatus;
  verificationTime: Date;
  benefitsDeducted: number;
  benefitUsage: {
    accountId: string;
    type: BenefitType;
    usageCount: number;
    beforeBalance: number;
    afterBalance: number;
  };
  companionsVerified: Array<{
    id: string;
    name: string;
    verified: boolean;
  }>;
  errors?: string[];
}

export interface WalkInVerificationRequest {
  userId: string;
  loungeId: string;
  verifierId: string;
  verificationMethod: string;
  flightDetails?: {
    pnr: string;
    flightNumber: string;
    cabinClass: string;
  };
  cardDetails?: {
    cardNumber: string;
    cardHolderName: string;
    cardBrand: string;
    cardLevel: string;
    cardIssuer: string;
  };
  guestCount: number;
  companionCount: number;
  childCount: number;
  childAges: number[];
  companions: Array<{
    firstName: string;
    lastName: string;
    dateOfBirth?: Date;
    isChild: boolean;
  }>;
}

export interface RevokeVerificationRequest {
  verificationId: string;
  reason: string;
  verifierId: string;
}

export interface CompanionVerificationRequest {
  companionId: string;
  verifierId: string;
  idDocument?: {
    type: string;
    number: string;
    expiryDate?: Date;
  };
}

export interface VerificationHistoryRequest {
  userId?: string;
  loungeId?: string;
  startDate?: Date;
  endDate?: Date;
  status?: VerificationStatus;
}

export interface VerificationSummary {
  total: number;
  byStatus: Record<VerificationStatus, number>;
  byBenefitType: Record<BenefitType, number>;
  totalGuests: number;
  totalCompanions: number;
  totalChildren: number;
  averageWaitTime: number;
}
