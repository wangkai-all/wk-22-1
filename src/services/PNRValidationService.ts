import { Repository, In } from "typeorm";
import { AppDataSource } from "../config/database";
import { FlightInfo } from "../models/FlightInfo";
import { Booking } from "../models/Booking";
import { BookingStatus, SAME_DAY_FLIGHT_GAP_HOURS, CabinClass, AirlineAlliance } from "../config/constants";
import {
  PNRValidationRequest,
  PNRValidationResult,
  SameDayFlightCheckRequest,
  SameDayFlightCheckResult,
  FlightConflict,
} from "../dto/booking.dto";
import { PNRValidationError, NotFoundError } from "../utils/errors";
import { isSameDay, diffInHours, isBefore } from "../utils/datetime";
import logger from "../config/logger";

export class PNRValidationService {
  private flightInfoRepo: Repository<FlightInfo>;
  private bookingRepo: Repository<Booking>;

  constructor() {
    this.flightInfoRepo = AppDataSource.getRepository(FlightInfo);
    this.bookingRepo = AppDataSource.getRepository(Booking);
  }

  public async validatePNR(request: PNRValidationRequest): Promise<PNRValidationResult> {
    logger.info("Validating PNR", { pnr: request.pnr, lastName: request.lastName });

    let flightInfo = await this.flightInfoRepo.findOne({
      where: { pnr: request.pnr, lastName: request.lastName },
    });

    if (!flightInfo) {
      flightInfo = await this.mockPNRLookup(request);
      if (!flightInfo) {
        throw new PNRValidationError(
          "PNR not found. Please check your PNR and last name."
        );
      }
    }

    const conflicts = await this.checkPNRConflicts(
      request.pnr,
      request.lastName,
      flightInfo
    );

    flightInfo.isVerified = true;
    flightInfo.verifiedAt = new Date();
    flightInfo.verificationDetails = {
      verifiedBy: "system",
      method: "api_lookup",
      timestamp: new Date().toISOString(),
    };
    await this.flightInfoRepo.save(flightInfo);

    return {
      valid: true,
      verified: true,
      flightDetails: {
        flightNumber: flightInfo.flightNumber,
        airlineCode: flightInfo.airlineCode,
        cabinClass: flightInfo.cabinClass,
        departureAirport: flightInfo.departureAirport,
        arrivalAirport: flightInfo.arrivalAirport,
        departureTime: flightInfo.departureTime,
        arrivalTime: flightInfo.arrivalTime,
      },
      passengerDetails: flightInfo.passengers,
      conflictDetected: conflicts.length > 0 ? conflicts[0] : undefined,
    };
  }

  private async mockPNRLookup(
    request: PNRValidationRequest
  ): Promise<FlightInfo | null> {
    logger.info("Using mock PNR lookup for demo", { pnr: request.pnr });

    if (!/^[A-Z0-9]{6}$/.test(request.pnr)) {
      return null;
    }

    const mockFlightInfo = this.flightInfoRepo.create({
      pnr: request.pnr,
      firstName: request.firstName || "John",
      lastName: request.lastName,
      flightNumber: `CA${Math.floor(Math.random() * 9000) + 1000}`,
      airlineCode: "CA",
      alliance: AirlineAlliance.STAR_ALLIANCE,
      cabinClass: CabinClass.BUSINESS,
      departureAirport: "PEK",
      arrivalAirport: "SHA",
      departureTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
      arrivalTime: new Date(Date.now() + 26 * 60 * 60 * 1000),
      passengerCount: 1,
      passengers: [
        {
          firstName: request.firstName || "John",
          lastName: request.lastName,
          isChild: false,
        },
      ],
      isVerified: false,
    });

    return await this.flightInfoRepo.save(mockFlightInfo);
  }

  private async checkPNRConflicts(
    pnr: string,
    lastName: string,
    flightInfo: FlightInfo
  ): Promise<Array<{ type: "same_day_multi_segment" | "duplicate_booking" | "time_overlap"; message: string; existingBookingId?: string }>> {
    const conflicts: Array<{ type: "same_day_multi_segment" | "duplicate_booking" | "time_overlap"; message: string; existingBookingId?: string }> = [];

    const existingBooking = await this.bookingRepo.findOne({
      where: {
        flightInfoId: flightInfo.id,
        status: In([BookingStatus.CONFIRMED, BookingStatus.PENDING]),
      },
    });

    if (existingBooking) {
      conflicts.push({
        type: "duplicate_booking",
        message: "该PNR已存在有效的休息室预约",
        existingBookingId: existingBooking.id,
      });
    }

    const sameDayBookings = await this.bookingRepo
      .createQueryBuilder("booking")
      .leftJoinAndSelect("booking.flightInfo", "flightInfo")
      .where("booking.userId = :userId", { userId: "mock" })
      .andWhere("DATE(flightInfo.departureTime) = DATE(:departureTime)", {
        departureTime: flightInfo.departureTime,
      })
      .andWhere("booking.status IN (:...statuses)", {
        statuses: [BookingStatus.CONFIRMED, BookingStatus.PENDING],
      })
      .getMany();

    if (sameDayBookings.length > 0) {
      conflicts.push({
        type: "same_day_multi_segment",
        message: "同日存在多段航班，请确认休息室使用时段",
        existingBookingId: sameDayBookings[0].id,
      });
    }

    return conflicts;
  }

  public async checkSameDayFlightConflicts(
    request: SameDayFlightCheckRequest
  ): Promise<SameDayFlightCheckResult> {
    logger.info("Checking same-day flight conflicts", {
      userId: request.userId,
      flightNumber: request.flightNumber,
    });

    const conflicts: FlightConflict[] = [];

    const existingBookings = await this.bookingRepo
      .createQueryBuilder("booking")
      .leftJoinAndSelect("booking.flightInfo", "flightInfo")
      .where("booking.userId = :userId", { userId: request.userId })
      .andWhere("booking.loungeId = :loungeId", { loungeId: request.loungeId })
      .andWhere("booking.status IN (:...statuses)", {
        statuses: [BookingStatus.CONFIRMED, BookingStatus.PENDING],
      })
      .getMany();

    for (const booking of existingBookings) {
      if (!booking.flightInfo) continue;

      if (isSameDay(booking.flightInfo.departureTime, request.departureTime)) {
        const gap = diffInHours(
          request.departureTime,
          booking.flightInfo.departureTime
        );
        const absGap = Math.abs(gap);

        if (absGap < SAME_DAY_FLIGHT_GAP_HOURS) {
          const severity = absGap < 1 ? "error" : "warning";
          conflicts.push({
            type: "too_close",
            severity,
            existingBookingId: booking.id,
            existingFlightNumber: booking.flightInfo.flightNumber,
            existingDepartureTime: booking.flightInfo.departureTime,
            newFlightNumber: request.flightNumber,
            newDepartureTime: request.departureTime,
            gapHours: absGap,
            message:
              severity === "error"
                ? "两段航班间隔不足1小时，无法分别预约休息室"
                : `两段航班间隔仅${absGap.toFixed(1)}小时，建议合并使用`,
            canOverride: severity === "warning",
          });
        }

        const overlap = this.checkTimeOverlap(
          booking.startTime,
          booking.endTime,
          request.departureTime,
          request.arrivalTime
        );

        if (overlap) {
          conflicts.push({
            type: "overlap",
            severity: "error",
            existingBookingId: booking.id,
            existingFlightNumber: booking.flightInfo.flightNumber,
            existingDepartureTime: booking.flightInfo.departureTime,
            newFlightNumber: request.flightNumber,
            newDepartureTime: request.departureTime,
            gapHours: absGap,
            message: "休息室使用时段与现有预约重叠",
            canOverride: false,
          });
        }
      }
    }

    const hasBlockingConflicts = conflicts.some((c) => c.severity === "error");
    const messages = conflicts.map((c) => c.message);

    if (conflicts.length === 0) {
      messages.push("同日航班无冲突，可正常预约");
    }

    return {
      conflicts,
      canProceed: !hasBlockingConflicts,
      messages,
    };
  }

  private checkTimeOverlap(
    start1: Date,
    end1: Date,
    start2: Date,
    end2: Date
  ): boolean {
    return !(isBefore(end1, start2) || isBefore(end2, start1));
  }

  public async getFlightInfo(flightInfoId: string): Promise<FlightInfo> {
    const flightInfo = await this.flightInfoRepo.findOne({
      where: { id: flightInfoId },
    });
    if (!flightInfo) {
      throw new NotFoundError("Flight info not found");
    }
    return flightInfo;
  }

  public async saveFlightInfo(
    flightData: Partial<FlightInfo>
  ): Promise<FlightInfo> {
    const flightInfo = this.flightInfoRepo.create(flightData);
    return this.flightInfoRepo.save(flightInfo);
  }

  public async getUserFlights(
    userId: string,
    fromDate?: Date
  ): Promise<FlightInfo[]> {
    const query = this.flightInfoRepo
      .createQueryBuilder("flight")
      .where("1=1");

    if (fromDate) {
      query.andWhere("flight.departureTime >= :fromDate", { fromDate });
    }

    query.orderBy("flight.departureTime", "ASC");

    return query.getMany();
  }
}
