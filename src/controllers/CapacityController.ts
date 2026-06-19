import { Request, Response, NextFunction } from "express";
import { CapacityCalendarService } from "../services/CapacityCalendarService";
import { handleError } from "../utils/errors";
import { PNRValidationService } from "../services/PNRValidationService";

export class CapacityController {
  private capacityService: CapacityCalendarService;
  private pnrService: PNRValidationService;

  constructor() {
    this.capacityService = new CapacityCalendarService();
    this.pnrService = new PNRValidationService();
  }

  public async createTimeSlot(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.capacityService.createTimeSlot(req.body);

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

  public async getTimeSlot(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const timeSlot = await this.capacityService.getTimeSlot(id);

      res.status(200).json({
        success: true,
        data: timeSlot,
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async updateTimeSlot(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const result = await this.capacityService.updateTimeSlot(id, req.body);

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

  public async getDayView(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { loungeId, date } = req.params;
      const result = await this.capacityService.getDayView(loungeId, date);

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

  public async getWeekView(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { loungeId, startDate } = req.params;
      const result = await this.capacityService.getWeekView(loungeId, startDate);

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

  public async generateTimeSlots(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { loungeId, startDate, endDate } = req.body;
      const result = await this.capacityService.generateTimeSlotsForDateRange(
        loungeId,
        startDate,
        endDate
      );

      res.status(201).json({
        success: true,
        data: result,
        count: result.length,
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async validatePNR(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.pnrService.validatePNR(req.body);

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

  public async checkFlightConflicts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.pnrService.checkSameDayFlightConflicts(req.body);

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

  public async getOverbookedSlots(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const threshold = parseFloat(req.query.threshold as string) || 0.9;
      const result = await this.capacityService.getOverbookedSlots(threshold);

      res.status(200).json({
        success: true,
        data: result,
        count: result.length,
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
