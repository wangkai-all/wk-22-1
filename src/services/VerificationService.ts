import { Repository } from "typeorm";
import { AppDataSource } from "../config/database";
import { Verification } from "../models/Verification";
import { Booking } from "../models/Booking";
import { Companion } from "../models/Companion";
import { BenefitAccount } from "../models/BenefitAccount";
import { Lounge } from "../models/Lounge";
import { BookingStatus, VerificationStatus, BenefitType, CHILD_AGE_LIMIT } from "../config/constants";
import {
  VerifyBookingRequest,
  VerifyBookingResponse,
  WalkInVerificationRequest,
  RevokeVerificationRequest,
  CompanionVerificationRequest,
  VerificationHistoryRequest,
  VerificationSummary,
} from "../dto/verification.dto";
import { BenefitDeductRequest } from "../dto/benefit.dto";
import { BenefitEngineService } from "./BenefitEngineService";
import { CapacityCalendarService } from "./CapacityCalendarService";
import { SettlementService } from "./SettlementService";
import {
  NotFoundError,
  ValidationError,
  BenefitNotEligibleError,
} from "../utils/errors";
import { isBefore, isAfter } from "../utils/datetime";
import logger from "../config/logger";

export class VerificationService {
  private verificationRepo: Repository<Verification>;
  private bookingRepo: Repository<Booking>;
  private companionRepo: Repository<Companion>;
  private benefitAccountRepo: Repository<BenefitAccount>;
  private loungeRepo: Repository<Lounge>;

  private benefitEngine: BenefitEngineService;
  private capacityService: CapacityCalendarService;
  private settlementService: SettlementService;

  constructor() {
    this.verificationRepo = AppDataSource.getRepository(Verification);
    this.bookingRepo = AppDataSource.getRepository(Booking);
    this.companionRepo = AppDataSource.getRepository(Companion);
    this.benefitAccountRepo = AppDataSource.getRepository(BenefitAccount);
    this.loungeRepo = AppDataSource.getRepository(Lounge);

    this.benefitEngine = new BenefitEngineService();
    this.capacityService = new CapacityCalendarService();
    this.settlementService = new SettlementService();
  }

  public async verifyBooking(
    request: VerifyBookingRequest
  ): Promise<VerifyBookingResponse> {
    logger.info("Verifying booking", { bookingId: request.bookingId });

    const booking = await this.bookingRepo.findOne({
      where: { id: request.bookingId },
      relations: ["lounge", "timeSlot", "companions"],
    });

    if (!booking) {
      throw new NotFoundError("Booking not found");
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new ValidationError(
        `Cannot verify booking with status: ${booking.status}`
      );
    }

    const now = new Date();
    const timeSlot = booking.timeSlot;

    if (isBefore(now, timeSlot.startTime)) {
      throw new ValidationError("Booking verification not yet available");
    }

    if (isAfter(now, timeSlot.endTime)) {
      throw new ValidationError("Booking has expired");
    }

    const existingVerification = await this.verificationRepo.findOne({
      where: { bookingId: request.bookingId },
    });

    if (existingVerification) {
      if (existingVerification.status === VerificationStatus.VERIFIED) {
        throw new ValidationError("Booking already verified");
      }
    }

    const errors: string[] = [];

    if (!request.pnrVerified && booking.flightInfoId) {
      errors.push("PNR verification required");
    }

    if (!request.idVerified) {
      errors.push("ID verification required");
    }

    if (!request.boardingPassVerified) {
      errors.push("Boarding pass verification required");
    }

    if (
      request.benefitAccountId &&
      request.benefitType !== BenefitType.CABIN_CLASS &&
      request.benefitType !== BenefitType.AIRLINE_ALLIANCE
    ) {
      if (!request.cardVerified) {
        errors.push("Card verification required for card benefits");
      }
    }

    const totalGuests =
      request.guestCount + request.companionCount + request.childCount;
    const expectedGuests =
      booking.guestCount + booking.companionCount + booking.childCount;

    if (totalGuests > expectedGuests) {
      errors.push(
        `Guest count exceeds booking: expected ${expectedGuests}, got ${totalGuests}`
      );
    }

    const companionsVerified = await this.verifyCompanions(
      booking.id,
      request.verifierId
    );

    const verifiedCompanions = companionsVerified.filter((c) => c.verified);
    const unverifiedCompanions = companionsVerified.filter((c) => !c.verified);

    if (unverifiedCompanions.length > 0 && !request.exceptions?.includes("companion_verification_override")) {
      errors.push(
        `${unverifiedCompanions.length} companions not verified: ${unverifiedCompanions
          .map((c) => c.name)
          .join(", ")}`
      );
    }

    let benefitUsageResult;
    if (booking.benefitAccountId) {
      const deductRequest: BenefitDeductRequest = {
        benefitAccountId: booking.benefitAccountId,
        userId: booking.userId,
        usageCount: request.guestCount,
        companionCount: verifiedCompanions.filter((c) => !c.verified).length,
        childCount: verifiedCompanions.filter(
          (c) => c.verified
        ).length,
      };

      try {
        benefitUsageResult = await this.benefitEngine.deductBenefit(
          deductRequest
        );
      } catch (error) {
        if (error instanceof BenefitNotEligibleError) {
          errors.push(error.message);
        } else {
          throw error;
        }
      }
    }

    const status =
      errors.length > 0
        ? VerificationStatus.FAILED
        : VerificationStatus.VERIFIED;

    const verification = this.verificationRepo.create({
      bookingId: request.bookingId,
      benefitAccountId: booking.benefitAccountId,
      verifierId: request.verifierId,
      status,
      benefitType: booking.benefitType!,
      verificationMethod: request.verificationMethod,
      verificationTime: now,
      guestCount: request.guestCount,
      companionCount: verifiedCompanions.filter((c) => !c.verified).length,
      childCount: verifiedCompanions.filter((c) => c.verified).length,
      benefitsDeducted: benefitUsageResult?.deducted || 0,
      verificationDetails: {
        pnrVerified: request.pnrVerified,
        cardVerified: request.cardVerified,
        idVerified: request.idVerified,
        boardingPassVerified: request.boardingPassVerified,
        exceptions: request.exceptions,
      },
      benefitUsage: benefitUsageResult
        ? {
            accountId: booking.benefitAccountId!,
            type: booking.benefitType!,
            usageCount: benefitUsageResult.deducted,
            beforeBalance: benefitUsageResult.beforeBalance,
            afterBalance: benefitUsageResult.afterBalance,
          }
        : undefined,
      loungeLocation: {
        airport: booking.lounge.airport,
        terminal: booking.lounge.terminal,
        loungeId: booking.loungeId,
      },
    });

    const savedVerification = await this.verificationRepo.save(verification);

    if (status === VerificationStatus.VERIFIED) {
      booking.status = BookingStatus.USED;
      await this.bookingRepo.save(booking);

      await this.capacityService.releaseCapacity({
        timeSlotId: booking.timeSlotId,
        bookingId: booking.id,
        reason: "check_in",
      });

      await this.settlementService.createSettlementRecord({
        bookingId: booking.id,
        verificationId: savedVerification.id,
        loungeId: booking.loungeId,
        loungeName: booking.lounge.name,
        benefitType: booking.benefitType!,
        transactionType: "verification",
        amount: booking.totalAmount,
        cost: booking.totalAmount * 0.3,
        revenue: booking.totalAmount * 0.7,
        guestCount: totalGuests,
        airlineCode: booking.flightInfo?.airlineCode,
        cardIssuer: await this.getCardIssuer(booking.benefitAccountId),
      });
    }

    logger.info("Verification completed", {
      verificationId: savedVerification.id,
      bookingId: request.bookingId,
      status,
    });

    return {
      verificationId: savedVerification.id,
      status,
      verificationTime: savedVerification.verificationTime,
      benefitsDeducted: savedVerification.benefitsDeducted,
      benefitUsage: savedVerification.benefitUsage!,
      companionsVerified,
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  private async verifyCompanions(
    bookingId: string,
    verifierId: string
  ): Promise<Array<{ id: string; name: string; verified: boolean }>> {
    const companions = await this.companionRepo.find({
      where: { bookingId },
    });

    const results = companions.map((c) => {
      const verified = this.isCompanionEligible(c);
      if (verified) {
        c.isCheckedIn = true;
        c.checkedInAt = new Date();
      }
      return {
        id: c.id,
        name: `${c.firstName} ${c.lastName}`,
        verified,
      };
    });

    await this.companionRepo.save(companions);
    return results;
  }

  private isCompanionEligible(companion: Companion): boolean {
    if (companion.isChild) {
      if (!companion.dateOfBirth) {
        return false;
      }

      const age = this.calculateAge(companion.dateOfBirth);
      return age <= CHILD_AGE_LIMIT;
    }

    return true;
  }

  private calculateAge(dateOfBirth: Date): number {
    const today = new Date();
    const birth = new Date(dateOfBirth);
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();

    if (
      monthDiff < 0 ||
      (monthDiff === 0 && today.getDate() < birth.getDate())
    ) {
      age--;
    }

    return age;
  }

  private async getCardIssuer(benefitAccountId?: string): Promise<string | undefined> {
    if (!benefitAccountId) return undefined;

    const account = await this.benefitAccountRepo.findOne({
      where: { id: benefitAccountId },
    });

    return account?.cardNumber;
  }

  public async walkInVerification(
    request: WalkInVerificationRequest
  ): Promise<VerifyBookingResponse> {
    logger.info("Processing walk-in verification", {
      userId: request.userId,
      loungeId: request.loungeId,
    });

    const lounge = await this.loungeRepo.findOne({
      where: { id: request.loungeId, isActive: true },
    });

    if (!lounge) {
      throw new NotFoundError("Lounge not found or inactive");
    }

    const eligibilityResult = await this.benefitEngine.checkEligibility({
      userId: request.userId,
      loungeId: request.loungeId,
      timeSlotId: "",
      flightDetails: request.flightDetails as any,
      cardDetails: request.cardDetails as any,
      companionCount: request.companionCount,
      childCount: request.childCount,
      childAges: request.childAges,
    });

    if (!eligibilityResult.primaryBenefit.eligible) {
      throw new BenefitNotEligibleError(
        "No eligible benefits found for walk-in access"
      );
    }

    const timeSlots = await this.capacityService.getDayView(
      request.loungeId,
      new Date().toISOString().split("T")[0]
    );

    const currentSlot = timeSlots.timeSlots.find(
      (slot) =>
        isBefore(slot.startTime, new Date()) &&
        isAfter(slot.endTime, new Date())
    );

    if (!currentSlot) {
      throw new ValidationError("No active time slot available");
    }

    const capacityCheck = await this.capacityService.checkCapacity({
      timeSlotId: currentSlot.id,
      guestCount: request.guestCount,
      companionCount: request.companionCount,
      childCount: request.childCount,
      priority: eligibilityResult.primaryBenefit.priority,
    });

    if (!capacityCheck.available) {
      throw new ValidationError("No capacity available for walk-in");
    }

    let benefitUsageResult;
    if (eligibilityResult.primaryBenefit.benefitAccountId) {
      benefitUsageResult = await this.benefitEngine.deductBenefit({
        benefitAccountId: eligibilityResult.primaryBenefit.benefitAccountId,
        userId: request.userId,
        usageCount: request.guestCount,
        companionCount: request.companionCount,
        childCount: request.childCount,
      });
    }

    const verification = this.verificationRepo.create({
      verifierId: request.verifierId,
      status: VerificationStatus.VERIFIED,
      benefitType: eligibilityResult.primaryBenefit.benefitType,
      benefitAccountId: eligibilityResult.primaryBenefit.benefitAccountId,
      verificationMethod: request.verificationMethod,
      verificationTime: new Date(),
      guestCount: request.guestCount,
      companionCount: request.companionCount,
      childCount: request.childCount,
      benefitsDeducted: benefitUsageResult?.deducted || 0,
      benefitUsage: benefitUsageResult
        ? {
            accountId: eligibilityResult.primaryBenefit.benefitAccountId!,
            type: eligibilityResult.primaryBenefit.benefitType,
            usageCount: benefitUsageResult.deducted,
            beforeBalance: benefitUsageResult.beforeBalance,
            afterBalance: benefitUsageResult.afterBalance,
          }
        : undefined,
      loungeLocation: {
        airport: lounge.airport,
        terminal: lounge.terminal,
        loungeId: lounge.id,
      },
    });

    const savedVerification = await this.verificationRepo.save(verification);

    await this.settlementService.createSettlementRecord({
      bookingId: undefined,
      verificationId: savedVerification.id,
      loungeId: lounge.id,
      loungeName: lounge.name,
      benefitType: eligibilityResult.primaryBenefit.benefitType,
      transactionType: "walk_in",
      amount: lounge.defaultPrice * (request.guestCount + request.companionCount),
      cost: lounge.defaultPrice * 0.3 * (request.guestCount + request.companionCount),
      revenue: lounge.defaultPrice * 0.7 * (request.guestCount + request.companionCount),
      guestCount: request.guestCount + request.companionCount + request.childCount,
      airlineCode: request.flightDetails?.flightNumber.substring(0, 2),
      cardIssuer: request.cardDetails?.cardIssuer,
    });

    logger.info("Walk-in verification completed", {
      verificationId: savedVerification.id,
    });

    return {
      verificationId: savedVerification.id,
      status: VerificationStatus.VERIFIED,
      verificationTime: savedVerification.verificationTime,
      benefitsDeducted: savedVerification.benefitsDeducted,
      benefitUsage: savedVerification.benefitUsage!,
      companionsVerified: [],
    };
  }

  public async revokeVerification(
    request: RevokeVerificationRequest
  ): Promise<void> {
    const verification = await this.verificationRepo.findOne({
      where: { id: request.verificationId },
    });

    if (!verification) {
      throw new NotFoundError("Verification record not found");
    }

    if (verification.status !== VerificationStatus.VERIFIED) {
      throw new ValidationError(
        `Cannot revoke verification with status: ${verification.status}`
      );
    }

    verification.status = VerificationStatus.REVOKED;
    verification.revocationReason = request.reason;
    verification.revokedAt = new Date();

    await this.verificationRepo.save(verification);

    if (verification.benefitAccountId && verification.benefitUsage) {
      await this.benefitEngine.refundBenefit(
        verification.benefitAccountId,
        verification.benefitUsage.usageCount
      );
    }

    logger.info("Verification revoked", {
      verificationId: request.verificationId,
      reason: request.reason,
    });
  }

  public async getVerificationHistory(
    request: VerificationHistoryRequest
  ): Promise<Verification[]> {
    const query = this.verificationRepo
      .createQueryBuilder("verification")
      .where("1=1");

    if (request.userId) {
      query.andWhere("verification.bookingId IN (SELECT id FROM booking WHERE userId = :userId)", {
        userId: request.userId,
      });
    }

    if (request.loungeId) {
      query.andWhere(
        "json_extract(verification.loungeLocation, '$.loungeId') = :loungeId",
        { loungeId: request.loungeId }
      );
    }

    if (request.startDate) {
      query.andWhere("verification.verificationTime >= :startDate", {
        startDate: request.startDate,
      });
    }

    if (request.endDate) {
      query.andWhere("verification.verificationTime <= :endDate", {
        endDate: request.endDate,
      });
    }

    if (request.status) {
      query.andWhere("verification.status = :status", { status: request.status });
    }

    query.orderBy("verification.verificationTime", "DESC");

    return query.getMany();
  }

  public async getVerificationSummary(
    request: VerificationHistoryRequest
  ): Promise<VerificationSummary> {
    const verifications = await this.getVerificationHistory(request);

    const summary: VerificationSummary = {
      total: verifications.length,
      byStatus: {} as Record<VerificationStatus, number>,
      byBenefitType: {} as Record<BenefitType, number>,
      totalGuests: 0,
      totalCompanions: 0,
      totalChildren: 0,
      averageWaitTime: 0,
    };

    for (const v of verifications) {
      summary.byStatus[v.status] = (summary.byStatus[v.status] || 0) + 1;
      summary.byBenefitType[v.benefitType] =
        (summary.byBenefitType[v.benefitType] || 0) + 1;
      summary.totalGuests += v.guestCount;
      summary.totalCompanions += v.companionCount;
      summary.totalChildren += v.childCount;
    }

    return summary;
  }

  public async verifyCompanion(
    request: CompanionVerificationRequest
  ): Promise<void> {
    const companion = await this.companionRepo.findOne({
      where: { id: request.companionId },
    });

    if (!companion) {
      throw new NotFoundError("Companion not found");
    }

    companion.isCheckedIn = true;
    companion.checkedInAt = new Date();
    if (request.idDocument) {
      companion.idDocument = request.idDocument;
    }

    await this.companionRepo.save(companion);

    logger.info("Companion verified", { companionId: request.companionId });
  }
}
