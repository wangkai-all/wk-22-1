import { Request, Response, NextFunction } from "express";
import { BookingService } from "../services/BookingService";
import { handleError } from "../utils/errors";
import { createBookingSchema, verifyBookingSchema, cancelBookingSchema, eligibilityCheckSchema } from "../validators/booking.validator";
import { BenefitEngineService } from "../services/BenefitEngineService";
import { BenefitEligibilityCheckRequest } from "../dto/benefit.dto";

export class BookingController {
  private bookingService: BookingService;
  private benefitEngine: BenefitEngineService;

  constructor() {
    this.bookingService = new BookingService();
    this.benefitEngine = new BenefitEngineService();
  }

  public async createBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { error, value } = createBookingSchema.validate(req.body);
      if (error) {
        res.status(400).json({
          code: "VALIDATION_ERROR",
          message: error.details[0].message,
        });
        return;
      }

      const result = await this.bookingService.createBooking(value);

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async cancelBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { error, value } = cancelBookingSchema.validate({
        bookingId: req.params.id,
        ...req.body,
      });
      if (error) {
        res.status(400).json({
          code: "VALIDATION_ERROR",
          message: error.details[0].message,
        });
        return;
      }

      await this.bookingService.cancelBooking({
        bookingId: value.bookingId,
        userId: req.body.userId || value.userId,
        reason: value.reason,
      });

      res.status(200).json({
        success: true,
        message: "Booking cancelled successfully",
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async getBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const userId = req.query.userId as string;

      if (!userId) {
        res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "userId is required",
        });
        return;
      }

      const booking = await this.bookingService.getBookingDetail(id, userId);

      res.status(200).json({
        success: true,
        data: booking,
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async getUserBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, status } = req.query;

      if (!userId) {
        res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "userId is required",
        });
        return;
      }

      const bookings = await this.bookingService.getUserBookings(
        userId as string,
        status as any
      );

      res.status(200).json({
        success: true,
        data: bookings,
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async checkEligibility(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { error, value } = eligibilityCheckSchema.validate(req.body);
      if (error) {
        res.status(400).json({
          code: "VALIDATION_ERROR",
          message: error.details[0].message,
        });
        return;
      }

      const result = await this.benefitEngine.checkEligibility(
        value as BenefitEligibilityCheckRequest
      );

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async getUserBenefits(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.params;

      const benefits = await this.benefitEngine.getUserBenefits(userId);

      res.status(200).json({
        success: true,
        data: benefits,
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }
}
