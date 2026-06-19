import { Repository } from "typeorm";
import { AppDataSource } from "../config/database";
import { TimeSlot } from "../models/TimeSlot";
import { Lounge } from "../models/Lounge";
import { Booking } from "../models/Booking";
import { WaitlistEntry } from "../models/WaitlistEntry";
import { BookingStatus, OVERBOOKING_THRESHOLD, WAITLIST_MAX_SIZE } from "../config/constants";
import {
  TimeSlotCreateRequest,
  TimeSlotUpdateRequest,
  CapacityCheckRequest,
  CapacityCheckResult,
  CapacityReserveRequest,
  CapacityReleaseRequest,
  CalendarDayView,
  CalendarWeekView,
} from "../dto/capacity.dto";
import { CapacityExceededError, NotFoundError, ValidationError } from "../utils/errors";
import { getDateKey, isWithinRange, addDays, isBefore, isAfter } from "../utils/datetime";
import logger from "../config/logger";

export class CapacityCalendarService {
  private timeSlotRepo: Repository<TimeSlot>;
  private loungeRepo: Repository<Lounge>;
  private bookingRepo: Repository<Booking>;
  private waitlistRepo: Repository<WaitlistEntry>;

  constructor() {
    this.timeSlotRepo = AppDataSource.getRepository(TimeSlot);
    this.loungeRepo = AppDataSource.getRepository(Lounge);
    this.bookingRepo = AppDataSource.getRepository(Booking);
    this.waitlistRepo = AppDataSource.getRepository(WaitlistEntry);
  }

  public async createTimeSlot(request: TimeSlotCreateRequest): Promise<TimeSlot> {
    const lounge = await this.loungeRepo.findOne({
      where: { id: request.loungeId, isActive: true },
    });
    if (!lounge) {
      throw new NotFoundError("Lounge not found or inactive");
    }

    if (isBefore(request.endTime, request.startTime)) {
      throw new ValidationError("End time must be after start time");
    }

    const existingSlot = await this.timeSlotRepo.findOne({
      where: {
        loungeId: request.loungeId,
        date: request.date,
        startTime: request.startTime,
        endTime: request.endTime,
      },
    });

    if (existingSlot) {
      throw new ValidationError("Time slot already exists for this period");
    }

    const timeSlot = this.timeSlotRepo.create({
      loungeId: request.loungeId,
      date: request.date,
      startTime: request.startTime,
      endTime: request.endTime,
      totalCapacity: request.totalCapacity || lounge.maxCapacity,
      maxWaitlistSize: request.maxWaitlistSize || WAITLIST_MAX_SIZE,
      overbookingThreshold: request.overbookingThreshold || OVERBOOKING_THRESHOLD,
      restrictions: request.restrictions || {
        allowWalkIn: true,
        allowAdvanceBooking: true,
        minBookingHours: 1,
      },
      isActive: true,
    });

    const savedSlot = await this.timeSlotRepo.save(timeSlot);
    logger.info("Time slot created", { timeSlotId: savedSlot.id, loungeId: request.loungeId });

    return savedSlot;
  }

  public async updateTimeSlot(
    timeSlotId: string,
    request: TimeSlotUpdateRequest
  ): Promise<TimeSlot> {
    const timeSlot = await this.timeSlotRepo.findOne({
      where: { id: timeSlotId },
    });
    if (!timeSlot) {
      throw new NotFoundError("Time slot not found");
    }

    if (request.totalCapacity !== undefined) {
      if (request.totalCapacity < timeSlot.reservedCount) {
        throw new ValidationError(
          `Cannot reduce capacity below current reservations (${timeSlot.reservedCount})`
        );
      }
      timeSlot.totalCapacity = request.totalCapacity;
    }

    if (request.maxWaitlistSize !== undefined) {
      timeSlot.maxWaitlistSize = request.maxWaitlistSize;
    }

    if (request.overbookingThreshold !== undefined) {
      if (request.overbookingThreshold < 0 || request.overbookingThreshold > 0.3) {
        throw new ValidationError("Overbooking threshold must be between 0 and 0.3");
      }
      timeSlot.overbookingThreshold = request.overbookingThreshold;
    }

    if (request.isActive !== undefined) {
      timeSlot.isActive = request.isActive;
    }

    if (request.restrictions) {
      timeSlot.restrictions = request.restrictions;
    }

    return this.timeSlotRepo.save(timeSlot);
  }

  public async getTimeSlot(timeSlotId: string): Promise<TimeSlot> {
    const timeSlot = await this.timeSlotRepo.findOne({
      where: { id: timeSlotId },
      relations: ["lounge"],
    });
    if (!timeSlot) {
      throw new NotFoundError("Time slot not found");
    }
    return timeSlot;
  }

  public async checkCapacity(request: CapacityCheckRequest): Promise<CapacityCheckResult> {
    const timeSlot = await this.getTimeSlot(request.timeSlotId);

    if (!timeSlot.isActive) {
      return {
        available: false,
        availableSeats: 0,
        effectiveCapacity: 0,
        overbooked: false,
        overbookingThreshold: timeSlot.overbookingThreshold,
        waitlistAvailable: false,
        waitlistPosition: -1,
        recommendedAction: "reject",
        reason: "Time slot is not active",
      };
    }

    const totalRequested =
      request.guestCount + request.companionCount + request.childCount;

    const effectiveCapacity = Math.floor(
      timeSlot.totalCapacity * (1 + timeSlot.overbookingThreshold)
    );

    const availableSeats = effectiveCapacity - timeSlot.reservedCount;
    const isOverbooked = timeSlot.reservedCount >= timeSlot.totalCapacity;
    const waitlistHasSpace = timeSlot.waitlistCount < timeSlot.maxWaitlistSize;

    if (availableSeats >= totalRequested) {
      return {
        available: true,
        availableSeats,
        effectiveCapacity,
        overbooked: isOverbooked,
        overbookingThreshold: timeSlot.overbookingThreshold,
        waitlistAvailable: waitlistHasSpace,
        waitlistPosition: -1,
        recommendedAction: "confirm",
        reason: "Capacity available",
      };
    }

    if (request.priority <= 2 && availableSeats > 0) {
      return {
        available: true,
        availableSeats,
        effectiveCapacity,
        overbooked: isOverbooked,
        overbookingThreshold: timeSlot.overbookingThreshold,
        waitlistAvailable: waitlistHasSpace,
        waitlistPosition: -1,
        recommendedAction: "confirm",
        reason: "High priority booking allowed with partial capacity",
      };
    }

    if (waitlistHasSpace) {
      const waitlistPosition = timeSlot.waitlistCount + 1;
      return {
        available: false,
        availableSeats,
        effectiveCapacity,
        overbooked: isOverbooked,
        overbookingThreshold: timeSlot.overbookingThreshold,
        waitlistAvailable: true,
        waitlistPosition,
        recommendedAction: "waitlist",
        reason: `Capacity full. Waitlist position: ${waitlistPosition}`,
      };
    }

    return {
      available: false,
      availableSeats,
      effectiveCapacity,
      overbooked: isOverbooked,
      overbookingThreshold: timeSlot.overbookingThreshold,
      waitlistAvailable: false,
      waitlistPosition: -1,
      recommendedAction: "reject",
      reason: "Capacity full and waitlist is closed",
    };
  }

  public async reserveCapacity(request: CapacityReserveRequest): Promise<void> {
    const timeSlot = await this.timeSlotRepo.findOne({
      where: { id: request.timeSlotId },
    });
    if (!timeSlot) {
      throw new NotFoundError("Time slot not found");
    }

    const totalGuests =
      request.guestCount + request.companionCount + request.childCount;

    const effectiveCapacity = Math.floor(
      timeSlot.totalCapacity * (1 + timeSlot.overbookingThreshold)
    );

    if (timeSlot.reservedCount + totalGuests > effectiveCapacity) {
      throw new CapacityExceededError(
        `Cannot reserve ${totalGuests} seats. Only ${
          effectiveCapacity - timeSlot.reservedCount
        } seats available.`
      );
    }

    timeSlot.reservedCount += totalGuests;
    await this.timeSlotRepo.save(timeSlot);

    logger.info("Capacity reserved", {
      timeSlotId: request.timeSlotId,
      bookingId: request.bookingId,
      guests: totalGuests,
      newReservedCount: timeSlot.reservedCount,
    });
  }

  public async releaseCapacity(request: CapacityReleaseRequest): Promise<void> {
    const timeSlot = await this.timeSlotRepo.findOne({
      where: { id: request.timeSlotId },
    });
    if (!timeSlot) {
      throw new NotFoundError("Time slot not found");
    }

    const booking = await this.bookingRepo.findOne({
      where: { id: request.bookingId },
    });
    if (!booking) {
      throw new NotFoundError("Booking not found");
    }

    const totalGuests =
      booking.guestCount + booking.companionCount + booking.childCount;

    timeSlot.reservedCount = Math.max(
      0,
      timeSlot.reservedCount - totalGuests
    );

    if (request.reason === "no_show") {
      timeSlot.noShowCount += totalGuests;
    }

    if (request.reason === "check_in") {
      timeSlot.checkedInCount += totalGuests;
    }

    await this.timeSlotRepo.save(timeSlot);

    logger.info("Capacity released", {
      timeSlotId: request.timeSlotId,
      bookingId: request.bookingId,
      reason: request.reason,
      releasedGuests: totalGuests,
      newReservedCount: timeSlot.reservedCount,
    });

    await this.tryPromoteWaitlist(timeSlot.id);
  }

  public async tryPromoteWaitlist(timeSlotId: string): Promise<WaitlistEntry | null> {
    const timeSlot = await this.getTimeSlot(timeSlotId);

    if (timeSlot.reservedCount >= timeSlot.totalCapacity) {
      return null;
    }

    const waitlistEntry = await this.waitlistRepo
      .createQueryBuilder("entry")
      .where("entry.timeSlotId = :timeSlotId", { timeSlotId })
      .andWhere("entry.status = :status", { status: BookingStatus.WAITLIST })
      .orderBy("entry.position", "ASC")
      .getOne();

    if (!waitlistEntry) {
      return null;
    }

    const availableSeats = timeSlot.totalCapacity - timeSlot.reservedCount;
    if (waitlistEntry.guestCount > availableSeats) {
      return null;
    }

    waitlistEntry.status = BookingStatus.CONFIRMED;
    waitlistEntry.promotedAt = new Date();
    waitlistEntry.promotionDetails = {
      reason: "Capacity released",
    };

    timeSlot.waitlistCount = Math.max(0, timeSlot.waitlistCount - 1);

    await this.waitlistRepo.save(waitlistEntry);
    await this.timeSlotRepo.save(timeSlot);

    logger.info("Waitlist entry promoted", {
      waitlistEntryId: waitlistEntry.id,
      timeSlotId,
      userId: waitlistEntry.userId,
    });

    return waitlistEntry;
  }

  public async getDayView(loungeId: string, date: string): Promise<CalendarDayView> {
    const lounge = await this.loungeRepo.findOne({
      where: { id: loungeId },
    });
    if (!lounge) {
      throw new NotFoundError("Lounge not found");
    }

    const timeSlots = await this.timeSlotRepo.find({
      where: { loungeId, date },
      order: { startTime: "ASC" },
    });

    const slotViews = timeSlots.map((slot) => ({
      id: slot.id,
      startTime: slot.startTime,
      endTime: slot.endTime,
      totalCapacity: slot.totalCapacity,
      reservedCount: slot.reservedCount,
      availableCount: slot.totalCapacity - slot.reservedCount,
      waitlistCount: slot.waitlistCount,
      utilizationRate: slot.totalCapacity > 0
        ? Math.round((slot.reservedCount / slot.totalCapacity) * 100)
        : 0,
      isActive: slot.isActive,
    }));

    const totalCapacity = slotViews.reduce((sum, s) => sum + s.totalCapacity, 0);
    const totalReserved = slotViews.reduce((sum, s) => sum + s.reservedCount, 0);
    const totalWaitlist = slotViews.reduce((sum, s) => sum + s.waitlistCount, 0);

    return {
      date,
      loungeId,
      loungeName: lounge.name,
      timeSlots: slotViews,
      totalCapacity,
      totalReserved,
      totalAvailable: totalCapacity - totalReserved,
      totalWaitlist,
      averageUtilization: slotViews.length > 0
        ? Math.round(
            slotViews.reduce((sum, s) => sum + s.utilizationRate, 0) /
              slotViews.length
          )
        : 0,
    };
  }

  public async getWeekView(
    loungeId: string,
    startDate: string
  ): Promise<CalendarWeekView> {
    const start = new Date(startDate);
    const days: CalendarDayView[] = [];

    for (let i = 0; i < 7; i++) {
      const date = addDays(start, i);
      const dateKey = getDateKey(date);
      const dayView = await this.getDayView(loungeId, dateKey);
      days.push(dayView);
    }

    const summary = days.reduce(
      (acc, day) => ({
        totalCapacity: acc.totalCapacity + day.totalCapacity,
        totalReserved: acc.totalReserved + day.totalReserved,
        totalAvailable: acc.totalAvailable + day.totalAvailable,
        peakUtilization: Math.max(acc.peakUtilization, day.averageUtilization),
        lowUtilization: Math.min(acc.lowUtilization, day.averageUtilization),
      }),
      {
        totalCapacity: 0,
        totalReserved: 0,
        totalAvailable: 0,
        peakUtilization: 0,
        lowUtilization: 100,
      }
    );

    return {
      weekStart: startDate,
      weekEnd: getDateKey(addDays(start, 6)),
      days,
      summary,
    };
  }

  public async generateTimeSlotsForDateRange(
    loungeId: string,
    startDate: string,
    endDate: string
  ): Promise<TimeSlot[]> {
    const lounge = await this.loungeRepo.findOne({
      where: { id: loungeId, isActive: true },
    });
    if (!lounge) {
      throw new NotFoundError("Lounge not found or inactive");
    }

    const createdSlots: TimeSlot[] = [];
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (!lounge.operatingHours) {
      throw new ValidationError("Lounge operating hours not configured");
    }

    const [openHour, openMin] = lounge.operatingHours.open
      .split(":")
      .map(Number);
    const [closeHour, closeMin] = lounge.operatingHours.close
      .split(":")
      .map(Number);

    let current = new Date(start);
    while (current <= end) {
      const dateKey = getDateKey(current);

      const slotStart = new Date(current);
      slotStart.setHours(openHour, openMin, 0, 0);

      const slotEnd = new Date(current);
      slotEnd.setHours(closeHour, closeMin, 0, 0);

      const existing = await this.timeSlotRepo.findOne({
        where: { loungeId, date: dateKey },
      });

      if (!existing) {
        const slot = await this.createTimeSlot({
          loungeId,
          date: dateKey,
          startTime: slotStart,
          endTime: slotEnd,
          totalCapacity: lounge.maxCapacity,
        });
        createdSlots.push(slot);
      }

      current = addDays(current, 1);
    }

    logger.info("Time slots generated", {
      loungeId,
      startDate,
      endDate,
      count: createdSlots.length,
    });

    return createdSlots;
  }

  public async getOverbookedSlots(threshold = 0.9): Promise<TimeSlot[]> {
    return this.timeSlotRepo
      .createQueryBuilder("slot")
      .where("slot.reservedCount > slot.totalCapacity * :threshold", {
        threshold,
      })
      .andWhere("slot.isActive = :active", { active: true })
      .andWhere("slot.startTime > :now", { now: new Date() })
      .getMany();
  }

  public async addToWaitlist(
    timeSlotId: string,
    userId: string,
    guestCount: number,
    priorityScore: number,
    priorityReasons: string[]
  ): Promise<WaitlistEntry> {
    const timeSlot = await this.getTimeSlot(timeSlotId);

    if (timeSlot.waitlistCount >= timeSlot.maxWaitlistSize) {
      throw new CapacityExceededError("Waitlist is full");
    }

    const maxPosition = await this.waitlistRepo
      .createQueryBuilder("entry")
      .where("entry.timeSlotId = :timeSlotId", { timeSlotId })
      .andWhere("entry.status = :status", { status: BookingStatus.WAITLIST })
      .select("MAX(entry.position)", "maxPos")
      .getRawOne();

    const newPosition = (maxPosition?.maxPos || 0) + 1;

    const expiresAt = new Date(timeSlot.startTime.getTime() - 2 * 60 * 60 * 1000);

    const waitlistEntry = this.waitlistRepo.create({
      timeSlotId,
      userId,
      guestCount,
      position: newPosition,
      priorityScore,
      priorityReasons,
      expiresAt,
      status: BookingStatus.WAITLIST,
    });

    const savedEntry = await this.waitlistRepo.save(waitlistEntry);

    timeSlot.waitlistCount += 1;
    await this.timeSlotRepo.save(timeSlot);

    logger.info("Added to waitlist", {
      entryId: savedEntry.id,
      timeSlotId,
      userId,
      position: newPosition,
    });

    return savedEntry;
  }

  public async removeFromWaitlist(waitlistEntryId: string): Promise<void> {
    const entry = await this.waitlistRepo.findOne({
      where: { id: waitlistEntryId },
    });
    if (!entry) {
      throw new NotFoundError("Waitlist entry not found");
    }

    entry.status = BookingStatus.CANCELLED;
    await this.waitlistRepo.save(entry);

    const timeSlot = await this.timeSlotRepo.findOne({
      where: { id: entry.timeSlotId },
    });
    if (timeSlot) {
      timeSlot.waitlistCount = Math.max(0, timeSlot.waitlistCount - 1);
      await this.timeSlotRepo.save(timeSlot);
    }

    await this.reorderWaitlist(entry.timeSlotId);
  }

  private async reorderWaitlist(timeSlotId: string): Promise<void> {
    const entries = await this.waitlistRepo
      .createQueryBuilder("entry")
      .where("entry.timeSlotId = :timeSlotId", { timeSlotId })
      .andWhere("entry.status = :status", { status: BookingStatus.WAITLIST })
      .orderBy("entry.priorityScore", "DESC")
      .addOrderBy("entry.createdAt", "ASC")
      .getMany();

    for (let i = 0; i < entries.length; i++) {
      entries[i].position = i + 1;
    }

    await this.waitlistRepo.save(entries);
  }
}
