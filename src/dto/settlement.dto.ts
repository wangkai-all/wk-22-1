import { BenefitType } from "../config/constants";

export interface CreateSettlementRequest {
  bookingId?: string;
  verificationId?: string;
  loungeId: string;
  loungeName: string;
  benefitType: BenefitType;
  transactionType: string;
  amount: number;
  cost: number;
  revenue: number;
  guestCount: number;
  airlineCode?: string;
  cardIssuer?: string;
}

export interface SettlementSummaryRequest {
  startDate: string;
  endDate: string;
  loungeId?: string;
  benefitType?: BenefitType;
  groupBy?: "lounge" | "benefitType" | "date" | "airline" | "cardIssuer";
}

export interface SettlementSummary {
  totalTransactions: number;
  totalAmount: number;
  totalCost: number;
  totalRevenue: number;
  totalGuests: number;
  byGroup: Array<{
    groupKey: string;
    transactions: number;
    amount: number;
    revenue: number;
    guests: number;
  }>;
}

export interface ReconciliationRequest {
  startDate: string;
  endDate: string;
  source: "airline" | "bank" | "creditCard" | "all";
}

export interface ReconciliationResult {
  period: {
    startDate: string;
    endDate: string;
  };
  totalExpected: number;
  totalReported: number;
  discrepancies: Array<{
    type: "missing" | "mismatch" | "duplicate";
    recordId: string;
    expected: number;
    actual: number;
    difference: number;
    description: string;
  }>;
  matchedCount: number;
  discrepancyCount: number;
  matchRate: number;
}

export interface GenerateReportRequest {
  reportType: "daily" | "weekly" | "monthly";
  date: string;
  loungeId?: string;
}

export interface OperationalMetrics {
  totalBookings: number;
  totalVerifications: number;
  totalCancellations: number;
  totalNoShows: number;
  totalRevenue: number;
  averageUtilization: number;
  peakHour: string;
  topBenefits: Array<{
    type: BenefitType;
    count: number;
    percentage: number;
  }>;
  loungePerformance: Array<{
    loungeId: string;
    loungeName: string;
    utilization: number;
    revenue: number;
  }>;
}
