import { Request, Response, NextFunction } from "express";
import { VerificationService } from "../services/VerificationService";
import { SettlementService } from "../services/SettlementService";
import { handleError } from "../utils/errors";

export class VerificationController {
  private verificationService: VerificationService;
  private settlementService: SettlementService;

  constructor() {
    this.verificationService = new VerificationService();
    this.settlementService = new SettlementService();
  }

  public async verifyBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.verificationService.verifyBooking(req.body);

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

  public async walkInVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.verificationService.walkInVerification(req.body);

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

  public async revokeVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.verificationService.revokeVerification(req.body);

      res.status(200).json({
        success: true,
        message: "Verification revoked successfully",
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async getVerificationHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.verificationService.getVerificationHistory(
        req.query as any
      );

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

  public async getVerificationSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.verificationService.getVerificationSummary(
        req.query as any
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

  public async getSettlementSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.settlementService.getSettlementSummary(
        req.query as any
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

  public async performReconciliation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.settlementService.performReconciliation(
        req.body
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

  public async generateReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.settlementService.generateOperationalReport(
        req.body
      );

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

  public async getReports(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate, reportType } = req.query;
      const result = await this.settlementService.getReports(
        startDate as string,
        endDate as string,
        reportType as string
      );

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

  public async getReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const result = await this.settlementService.getReport(id);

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

  public async markSettled(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      await this.settlementService.markSettled(id);

      res.status(200).json({
        success: true,
        message: "Settlement record marked as settled",
      });
    } catch (error) {
      const err = handleError(error);
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
      });
    }
  }

  public async verifyCompanion(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await this.verificationService.verifyCompanion(req.body);

      res.status(200).json({
        success: true,
        message: "Companion verified successfully",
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
