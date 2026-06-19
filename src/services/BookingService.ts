import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";
import { AppDataSource } from "../config/database";
import { Booking } from "../models/Booking";
import { Companion } from "../models/Companion";
import { TimeSlot } from "../models/TimeSlot";
import { Lounge } from "../models/Lounge";
import { FlightInfo } from "../models/FlightInfo";
import { BookingStatus, BenefitType, BOOKING_TIMEOUT_MINUTES, CHILD_AGE_LIMIT } from "../config/constants";
import {
  CreateBookingRequest,
  CreateBookingResponse,
  CancelBookingRequest,
  BookingDetailResponse,
} from "../dto/booking.dto";
import { BenefitEligibilityCheckRequest } from "../dto/benefit.dto";
import { BenefitEngineService } from "./BenefitEngineService";
import { CapacityCalendarService } from "./CapacityCalendarService";
import { PNRValidationService } from "./PNRValidationService";
import {
  NotFoundError,
  ValidationError,
  CapacityExceededError,
  BookingConflictError,
} from "../utils/errors";
import { addMinutes, isBefore, isAfter } from "../utils/datetime";
import logger from "../config/logger";

export class BookingService {
  private bookingRepo: Repository<Booking>;
  private companionRepo: Repository<Companion>;
  private timeSlotRepo: Repository<TimeSlot>;
  private loungeRepo: Repository<Lounge>;
  private flightInfoRepo: Repository<FlightInfo>;

  private benefitEngine: BenefitEngineService;
  private capacityService: CapacityCalendarService;
  private pnrService: PNRValidationService;

  constructor() {
    this.bookingRepo = AppDataSource.getRepository(Booking);
    this.companionRepo = AppDataSource.getRepository(Companion);
    this.timeSlotRepo = AppDataSource.getRepository(TimeSlot);
    this.loungeRepo = AppDataSource.getRepository(Lounge);
    this.flightInfoRepo = AppDataSource.getRepository(FlightInfo);

    this.benefitEngine = new BenefitEngineService();
    this.capacityService = new CapacityCalendarService();
    this.pnrService = new PNRValidationService();
  }

  public async createBooking(
    request: CreateBookingRequest
  ): Promise<CreateBookingResponse> {
    logger.info("Creating booking", {
      userId: request.userId,
      loungeId: request.loungeId,
    });

    const timeSlot = await this.capacityService.getTimeSlot(request.timeSlotId);
    const lounge = await this.loungeRepo.findOne({
      where: { id: request.loungeId, isActive: true },
    });

    if (!lounge) {
      throw new NotFoundError("Lounge not found or inactive");
    }

    if (!timeSlot.isActive) {
      throw new ValidationError("Selected time slot is not active");
    }

    if (isBefore(timeSlot.endTime, new Date())) {
      throw new ValidationError("Cannot book past time slots");
    }

    await this.validateGuestCount(request, lounge);

    let flightInfo: FlightInfo | null = null;
    if (request.flightDetails) {
      const pnrResult = await this.pnrService.validatePNR({
        pnr: request.flightDetails.pnr,
        lastName: request.flightDetails.lastName,
        firstName: request.flightDetails.firstName,
      });

      if (!pnrResult.valid) {
        flightInfo = await this.pnrService.saveFlightInfo({
          ...request.flightDetails,
          isVerified: true,
          verifiedAt: new Date(),
        });
      }

      const conflictCheck = await this.pnrService.checkSameDayFlightConflicts({
        userId: request.userId,
        loungeId: request.loungeId,
        date: timeSlot.date,
        departureTime: request.flightDetails.departureTime,
        arrivalTime: request.flightDetails.arrivalTime,
        flightNumber: request.flightDetails.flightNumber,
      });

      if (!conflictCheck.canProceed) {
        throw new BookingConflictError(
          conflictCheck.messages.join("; ")
        );
      }
    }

    const eligibilityRequest: BenefitEligibilityCheckRequest = {
      userId: request.userId,
      loungeId: request.loungeId,
      timeSlotId: request.timeSlotId,
      flightDetails: request.flightDetails,
      cardDetails: request.cardDetails,
      companionCount: request.companionCount,
      childCount: request.childCount,
      childAges: request.childAges,
    };

    const benefitResult = await this.benefitEngine.checkEligibility(
      eligibilityRequest);

    const capacityCheck = await this.capacityService.checkCapacity({
      timeSlotId: request.timeSlotId,
      guestCount: 1,
      companionCount: request.companionCount,
      childCount: request.childCount,
      priority: benefitResult.primaryBenefit.priority,
    });

    let bookingStatus: BookingStatus;
    let waitlistPosition: number | undefined;

    if (capacityCheck.recommendedAction === "reject") {
      throw new CapacityExceededError(capacityCheck.reason);
    }

    if (capacityCheck.recommendedAction === "waitlist") {
      if (!request.useWaitlist) {
        bookingStatus = BookingStatus.WAITLIST;
        waitlistPosition = capacityCheck.waitlistPosition;

        await this.capacityService.addToWaitlist(
          request.timeSlotId,
          request.userId,
          1 + request.companionCount + request.childCount,
          benefitResult.primaryBenefit.priority,
          benefitResult.warnings
        );
      } else {
          throw new CapacityExceededError(capacityCheck.reason);
      }
    } else {
      bookingStatus = BookingStatus.CONFIRMED;

      await this.capacityService.reserveCapacity({
        timeSlotId: request.timeSlotId,
        bookingId: "",
        guestCount: 1,
        companionCount: request.companionCount,
        childCount: request.childCount,
      });
    }

    const totalAmount = this.calculateTotalAmount(
      request,
      lounge,
      benefitResult,
      timeSlot
    );

    const bookingNumber = this.generateBookingNumber();
    const expiresAt = addMinutes(new Date(), BOOKING_TIMEOUT_MINUTES);
    const now = new Date();

    const booking = this.bookingRepo.create({
      bookingNumber,
      userId: request.userId,
      loungeId: request.loungeId,
      timeSlotId: request.timeSlotId,
      flightInfoId: flightInfo?.id,
      benefitRuleId: benefitResult.primaryBenefit.benefitRuleId,
      benefitAccountId: benefitResult.primaryBenefit.benefitAccountId,
      status: bookingStatus,
      benefitType: benefitResult.primaryBenefit.benefitType,
      guestCount: 1,
      companionCount: request.companionCount,
      childCount: request.childCount,
      totalAmount,
      paidAmount: benefitResult.primaryBenefit.eligible ? 0 : totalAmount,
      startTime: timeSlot.startTime,
      endTime: timeSlot.endTime,
      confirmedAt:
        bookingStatus === BookingStatus.CONFIRMED ? now : undefined,
      expiresAt,
      waitlistPosition,
      priority: {
        level: benefitResult.primaryBenefit.priority,
        reason: benefitResult.primaryBenefit.benefitType,
      },
      notes: benefitResult.warnings,
    });

    const savedBooking = await this.bookingRepo.save(booking);

    if (request.companions && request.companions.length > 0) {
      await this.createCompanions(savedBooking.id, request.companions);
    }

    if (bookingStatus === BookingStatus.CONFIRMED) {
      await this.capacityService.reserveCapacity({
        timeSlotId: request.timeSlotId,
        bookingId: savedBooking.id,
        guestCount: 1,
        companionCount: request.companionCount,
        childCount: request.childCount,
      });
    }

    logger.info("Booking created", {
      bookingId: savedBooking.id,
      bookingNumber,
      status: bookingStatus,
    });

    return {
      bookingId: savedBooking.id,
      bookingNumber,
      status: bookingStatus,
      waitlistPosition,
      expiresAt,
      totalAmount,
      warnings: benefitResult.warnings,
      benefitUsed: {
        type: benefitResult.primaryBenefit.benefitType,
        ruleId: benefitResult.primaryBenefit.benefitRuleId,
        accountId: benefitResult.primaryBenefit.benefitAccountId,
        remainingUses: benefitResult.primaryBenefit.remainingUses,
      },
    };
  }

  private validateGuestCount(
    request: CreateBookingRequest,
    lounge: Lounge
  ): void {
    const maxCompanions = lounge.companionPolicy?.maxCount || 2;
    if (request.companionCount > maxCompanions) {
      throw new ValidationError(
      `Maximum ${maxCompanions} companions allowed`
    );
    }

    const freeChildCount = lounge.childPolicy?.freeChildCount || 1;
    const freeChildren = request.childAges.filter(
      (age) => age <= CHILD_AGE_LIMIT
    ).length;

    if (freeChildren > freeChildCount + request.childCount) {
      throw new ValidationError(
        `Maximum ${freeChildCount} free children allowed, ${freeChildren} provided`
      );
    }

    if (request.companions) {
      if (
        request.companions.filter((c) => c.isChild).length !== request.childCount
      ) {
        throw new ValidationError(
          "Child count mismatch between companions and childCount"
        );
      }
    }
  }

  private calculateTotalAmount(
    request: CreateBookingRequest,
    lounge: Lounge,
    benefitResult: any,
    timeSlot: TimeSlot
  ): number {
    let total = 0;

    if (!benefitResult.primaryBenefit.eligible) {
      total += lounge.defaultPrice;
    }

    const maxFreeChildren = benefitResult.totalChildrenAllowed || 0;
    const freeChildren = request.childAges.filter(
      (age) => age <= CHILD_AGE_LIMIT
    ).length;

    const paidChildren = Math.max(0, freeChildren - maxFreeChildren);
    total += paidChildren * (lounge.childPolicy?.childPrice || lounge.defaultPrice * 0.5);

    const maxCompanions = benefitResult.totalCompanionsAllowed || 0;
    const paidCompanions = Math.max(0, request.companionCount - maxCompanions);
    total += paidCompanions * (lounge.companionPolicy?.pricePerPerson || lounge.defaultPrice);

    return Math.round(total * 100) / 100;
  }

  private generateBookingNumber(): string {
    return `LB${Date.now().toString(36).toUpperCase()}${uuidv4()
      .slice(0, 4)
      .toUpperCase()}`;
  }

  private async createCompanions(
    bookingId: string,
    companions: CreateBookingRequest["companions"]
  ): Promise<void> {
    const companionEntities = companions.map((c) =>
      this.companionRepo.create({
        bookingId,
        firstName: c.firstName,
        lastName: c.lastName,
        dateOfBirth: c.dateOfBirth,
        isChild: c.isChild,
      })
    );

    await this.companionRepo.save(companionEntities);
  }

  public async cancelBooking(
    request: CancelBookingRequest
  ): Promise<void> {
    const booking = await this.bookingRepo.findOne({
      where: { id: request.bookingId, userId: request.userId },
    });

    if (!booking) {
      throw new NotFoundError("Booking not found");
    }

    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.USED ||
      booking.status === BookingStatus.EXPIRED
    ) {
      throw new ValidationError(
        `Cannot cancel booking with status: ${booking.status}`
      );
    }

    if (isAfter(new Date(), booking.startTime)) {
      throw new ValidationError(
        "Cannot cancel booking after start time"
      );
    }

    const oldStatus = booking.status;
    booking.status = BookingStatus.CANCELLED;
    booking.cancelledAt = new Date();

    await this.bookingRepo.save(booking);

    if (oldStatus === BookingStatus.CONFIRMED || oldStatus === BookingStatus.PENDING) {
      await this.capacityService.releaseCapacity({
        timeSlotId: booking.timeSlotId,
        bookingId: booking.id,
        reason: "cancellation",
      });
    }

    if (booking.benefitAccountId) {
      const totalGuests =
        booking.guestCount + booking.companionCount + booking.childCount;
      await this.benefitEngine.refundBenefit(
        booking.benefitAccountId,
        totalGuests
      );
    }

    logger.info("Booking cancelled", {
      bookingId: request.bookingId,
      reason: request.reason,
    });
  }

  public async getBookingDetail(
    bookingId: string, userId: string
  ): Promise<BookingDetailResponse> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId, userId },
      relations: ["lounge", "timeSlot", "flightInfo", "companions"],
    });

    if (!booking) {
      throw new NotFoundError("Booking not found");
    }

    const timeSlot = await this.capacityService.getTimeSlot(booking.timeSlotId);

    return {
      id: booking.id,
      bookingNumber: booking.bookingNumber,
      status: booking.status,
      lounge: {
        id: booking.loungeId,
        name: timeSlot.lounge.name,
        airport: timeSlot.lounge.airport,
        terminal: timeSlot.lounge.terminal,
      },
      timeSlot: {
        id: booking.timeSlotId,
        startTime: booking.startTime,
        endTime: booking.endTime,
      },
      flightInfo: booking.flightInfo
        ? {
            pnr: booking.flightInfo.pnr,
            flightNumber: booking.flightInfo.flightNumber,
            departureTime: booking.flightInfo.departureTime,
            cabinClass: booking.flightInfo.cabinClass,
          }
        : undefined,
      benefit: {
        type: booking.benefitType!,
        ruleId: booking.benefitRuleId!,
        accountId: booking.benefitAccountId,
      },
      guests: {
        primary: booking.guestCount,
        companions: booking.companionCount,
        children: booking.childCount,
        total:
          booking.guestCount + booking.companionCount + booking.childCount,
      },
      pricing: {
        totalAmount: booking.totalAmount,
        paidAmount: booking.paidAmount,
        pointsUsed: booking.pointsUsed,
      },
      timing: {
        createdAt: booking.createdAt,
        confirmedAt: booking.confirmedAt,
        cancelledAt: booking.cancelledAt,
        expiresAt: booking.expiresAt,
      },
      waitlist:
        booking.status === BookingStatus.WAITLIST
          ? {
              position: booking.waitlistPosition!,
              expiresAt: booking.waitlistExpiresAt!,
            }
          : undefined,
      companions: booking.companions.map((c) => ({
        id: c.id,
        firstName: c.firstName,
        lastName: c.lastName,
        isChild: c.isChild,
        isCheckedIn: c.isCheckedIn,
      })),
    };
  }

  public async expireBookings(): Promise<number> {
    const now = new Date();
    const expiredBookings = await this.bookingRepo
      .createQueryBuilder("booking")
      .where("booking.status IN (:...statuses)", {
        statuses: [BookingStatus.PENDING, BookingStatus.WAITLIST],
      })
      .andWhere("booking.expiresAt < :now", { now })
      .getMany();

    let count = 0;
    for (const booking of expiredBookings) {
      const oldStatus = booking.status;
      booking.status = BookingStatus.EXPIRED;
      await this.bookingRepo.save(booking);

      if (oldStatus === BookingStatus.PENDING) {
        await this.capacityService.releaseCapacity({
          timeSlotId: booking.timeSlotId,
          bookingId: booking.id,
          reason: "expiry",
        });
      }

      count++;
    }

    logger.info("Expired bookings processed", { count });
    return count;
  }

  public async getUserBookings(
    userId: string,
    status?: BookingStatus
  ): Promise<Booking[]> {
    const where: any = { userId };
    if (status) {
      where.status = status;
    }

    return this.bookingRepo.find({
      where,
      relations: ["lounge", "timeSlot", "flightInfo"],
      order: { createdAt: "DESC" },
    });
  }
}
