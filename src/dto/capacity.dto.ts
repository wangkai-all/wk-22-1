export interface TimeSlotCreateRequest {
  loungeId: string;
  date: string;
  startTime: Date;
  endTime: Date;
  totalCapacity?: number;
  maxWaitlistSize?: number;
  overbookingThreshold?: number;
  restrictions?: {
    allowWalkIn: boolean;
    allowAdvanceBooking: boolean;
    minBookingHours: number;
  };
}

export interface TimeSlotUpdateRequest {
  totalCapacity?: number;
  maxWaitlistSize?: number;
  overbookingThreshold?: number;
  isActive?: boolean;
  restrictions?: {
    allowWalkIn: boolean;
    allowAdvanceBooking: boolean;
    minBookingHours: number;
  };
}

export interface CapacityCheckRequest {
  timeSlotId: string;
  guestCount: number;
  companionCount: number;
  childCount: number;
  priority: number;
}

export interface CapacityCheckResult {
  available: boolean;
  availableSeats: number;
  effectiveCapacity: number;
  overbooked: boolean;
  overbookingThreshold: number;
  waitlistAvailable: boolean;
  waitlistPosition: number;
  recommendedAction: "confirm" | "waitlist" | "reject";
  reason: string;
}

export interface CapacityReserveRequest {
  timeSlotId: string;
  bookingId: string;
  guestCount: number;
  companionCount: number;
  childCount: number;
}

export interface CapacityReleaseRequest {
  timeSlotId: string;
  bookingId: string;
  reason: "cancellation" | "expiry" | "no_show" | "check_in";
}

export interface CalendarDayView {
  date: string;
  loungeId: string;
  loungeName: string;
  timeSlots: Array<{
    id: string;
    startTime: Date;
    endTime: Date;
    totalCapacity: number;
    reservedCount: number;
    availableCount: number;
    waitlistCount: number;
    utilizationRate: number;
    isActive: boolean;
  }>;
  totalCapacity: number;
  totalReserved: number;
  totalAvailable: number;
  totalWaitlist: number;
  averageUtilization: number;
}

export interface CalendarWeekView {
  weekStart: string;
  weekEnd: string;
  days: CalendarDayView[];
  summary: {
    totalCapacity: number;
    totalReserved: number;
    totalAvailable: number;
    peakUtilization: number;
    lowUtilization: number;
  };
}
