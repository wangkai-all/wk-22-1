export enum BookingStatus {
  PENDING = "pending",
  CONFIRMED = "confirmed",
  CANCELLED = "cancelled",
  EXPIRED = "expired",
  USED = "used",
  WAITLIST = "waitlist",
}

export enum VerificationStatus {
  PENDING = "pending",
  VERIFIED = "verified",
  FAILED = "failed",
  REVOKED = "revoked",
}

export enum BenefitType {
  CABIN_CLASS = "cabin_class",
  AIRLINE_ALLIANCE = "airline_alliance",
  BANK_CARD = "bank_card",
  CREDIT_CARD = "credit_card",
  PAID = "paid",
  MEMBERSHIP = "membership",
}

export enum CabinClass {
  FIRST = "first",
  BUSINESS = "business",
  PREMIUM_ECONOMY = "premium_economy",
  ECONOMY = "economy",
}

export enum AirlineAlliance {
  STAR_ALLIANCE = "star_alliance",
  SKYTEAM = "skyteam",
  ONEWORLD = "oneworld",
  NONE = "none",
}

export enum PriorityLevel {
  HIGHEST = 1,
  HIGH = 2,
  MEDIUM = 3,
  LOW = 4,
  LOWEST = 5,
}

export const BENEFIT_PRIORITY: Record<BenefitType, PriorityLevel> = {
  [BenefitType.PAID]: PriorityLevel.HIGHEST,
  [BenefitType.CABIN_CLASS]: PriorityLevel.HIGH,
  [BenefitType.MEMBERSHIP]: PriorityLevel.HIGH,
  [BenefitType.AIRLINE_ALLIANCE]: PriorityLevel.MEDIUM,
  [BenefitType.CREDIT_CARD]: PriorityLevel.LOW,
  [BenefitType.BANK_CARD]: PriorityLevel.LOWEST,
};

export const MAX_COMPANIONS = 2;
export const CHILD_AGE_LIMIT = 12;
export const BOOKING_TIMEOUT_MINUTES = 30;
export const OVERBOOKING_THRESHOLD = 0.1;
export const WAITLIST_MAX_SIZE = 10;
export const SAME_DAY_FLIGHT_GAP_HOURS = 2;
