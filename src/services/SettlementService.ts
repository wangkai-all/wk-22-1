import { Repository, Between } from "typeorm";
import { AppDataSource } from "../config/database";
import { SettlementRecord } from "../models/SettlementRecord";
import { OperationalReport } from "../models/OperationalReport";
import { Booking } from "../models/Booking";
import { Verification } from "../models/Verification";
import { BookingStatus, BenefitType } from "../config/constants";
import {
  CreateSettlementRequest,
  SettlementSummaryRequest,
  SettlementSummary,
  ReconciliationRequest,
  ReconciliationResult,
  GenerateReportRequest,
  OperationalMetrics,
} from "../dto/settlement.dto";
import { getDateKey } from "../utils/datetime";
import logger from "../config/logger";

export class SettlementService {
  private settlementRepo: Repository<SettlementRecord>;
  private reportRepo: Repository<OperationalReport>;
  private bookingRepo: Repository<Booking>;
  private verificationRepo: Repository<Verification>;

  constructor() {
    this.settlementRepo = AppDataSource.getRepository(SettlementRecord);
    this.reportRepo = AppDataSource.getRepository(OperationalReport);
    this.bookingRepo = AppDataSource.getRepository(Booking);
    this.verificationRepo = AppDataSource.getRepository(Verification);
  }

  public async createSettlementRecord(
    request: CreateSettlementRequest
  ): Promise<SettlementRecord> {
    const record = this.settlementRepo.create({
      settlementDate: getDateKey(new Date()),
      bookingId: request.bookingId,
      verificationId: request.verificationId,
      loungeId: request.loungeId,
      loungeName: request.loungeName,
      benefitType: request.benefitType,
      transactionType: request.transactionType,
      amount: request.amount,
      cost: request.cost,
      revenue: request.revenue,
      guestCount: request.guestCount,
      airlineCode: request.airlineCode,
      cardIssuer: request.cardIssuer,
      settlementStatus: "pending",
      breakdown: [
        {
          description: "Service Fee",
          amount: request.revenue,
          type: "revenue",
        },
        {
          description: "Partner Cost",
          amount: request.cost,
          type: "cost",
        },
      ],
    });

    const saved = await this.settlementRepo.save(record);
    logger.info("Settlement record created", {
      settlementId: saved.id,
      amount: request.amount,
    });
    return saved;
  }

  public async getSettlementSummary(
    request: SettlementSummaryRequest
  ): Promise<SettlementSummary> {
    const where: any = {
      settlementDate: Between(request.startDate, request.endDate),
    };
    if (request.loungeId) {
      where.loungeId = request.loungeId;
    }
    if (request.benefitType) {
      where.benefitType = request.benefitType;
    }

    const records = await this.settlementRepo.find({ where });

    const summary: SettlementSummary = {
      totalTransactions: records.length,
      totalAmount: 0,
      totalCost: 0,
      totalRevenue: 0,
      totalGuests: 0,
      byGroup: [],
    };

    const groupMap = new Map<
      string,
      { transactions: number; amount: number; revenue: number; guests: number }
    >();

    for (const record of records) {
      summary.totalAmount += record.amount;
      summary.totalCost += record.cost;
      summary.totalRevenue += record.revenue;
      summary.totalGuests += record.guestCount;

      let groupKey = "total";
      if (request.groupBy === "lounge") {
        groupKey = record.loungeId;
      } else if (request.groupBy === "benefitType") {
        groupKey = record.benefitType;
      } else if (request.groupBy === "date") {
        groupKey = record.settlementDate;
      } else if (request.groupBy === "airline") {
        groupKey = record.airlineCode || "unknown";
      } else if (request.groupBy === "cardIssuer") {
        groupKey = record.cardIssuer || "unknown";
      }

      const existing = groupMap.get(groupKey) || {
        transactions: 0,
        amount: 0,
        revenue: 0,
        guests: 0,
      };

      existing.transactions++;
      existing.amount += record.amount;
      existing.revenue += record.revenue;
      existing.guests += record.guestCount;

      groupMap.set(groupKey, existing);
    }

    summary.byGroup = Array.from(groupMap.entries()).map(
      ([groupKey, data]) => ({
        groupKey,
        ...data,
      })
    );

    return summary;
  }

  public async performReconciliation(
    request: ReconciliationRequest
  ): Promise<ReconciliationResult> {
    logger.info("Performing reconciliation", {
      source: request.source,
      startDate: request.startDate,
      endDate: request.endDate,
    });

    const settlements = await this.settlementRepo.find({
      where: {
        settlementDate: Between(request.startDate, request.endDate),
      },
    });

    const verifications = await this.verificationRepo.find({
      where: {
        verificationTime: Between(
          new Date(request.startDate),
          new Date(request.endDate)
        ),
      },
    });

    const discrepancies: ReconciliationResult["discrepancies"] = [];
    const matchedIds = new Set<string>();

    for (const verification of verifications) {
      const settlement = settlements.find(
        (s) => s.verificationId === verification.id
      );

      if (!settlement) {
        discrepancies.push({
          type: "missing",
          recordId: verification.id,
          expected: verification.benefitsDeducted,
          actual: 0,
          difference: verification.benefitsDeducted,
          description: `Settlement record missing for verification ${verification.id}`,
        });
      } else {
        matchedIds.add(verification.id);

        if (
          Math.abs(settlement.amount - verification.benefitsDeducted) >
          0.01
        ) {
          discrepancies.push({
            type: "mismatch",
            recordId: verification.id,
            expected: verification.benefitsDeducted,
            actual: settlement.amount,
            difference:
              settlement.amount - verification.benefitsDeducted,
            description: `Amount mismatch for verification ${verification.id}`,
          });
        }
      }
    }

    for (const settlement of settlements) {
      if (
        settlement.verificationId &&
        !matchedIds.has(settlement.verificationId)
      ) {
        discrepancies.push({
          type: "duplicate",
          recordId: settlement.id,
          expected: 0,
          actual: settlement.amount,
          difference: settlement.amount,
          description: `Settlement record ${settlement.id} has no matching verification`,
        });
      }
    }

    const totalExpected = verifications.reduce(
      (sum, v) => sum + v.benefitsDeducted,
      0
    );
    const totalReported = settlements.reduce(
      (sum, s) => sum + s.amount,
      0
    );

    const result: ReconciliationResult = {
      period: {
        startDate: request.startDate,
        endDate: request.endDate,
      },
      totalExpected,
      totalReported,
      discrepancies,
      matchedCount: matchedIds.size,
      discrepancyCount: discrepancies.length,
      matchRate:
        verifications.length > 0
          ? matchedIds.size / verifications.length
          : 1,
    };

    for (const record of settlements) {
      record.reconciliation = {
        matched: matchedIds.has(record.verificationId!),
        discrepancies: discrepancies
          .filter((d) => d.recordId === record.verificationId)
          .map((d) => d.description),
      };
      await this.settlementRepo.save(record);
    }

    logger.info("Reconciliation completed", {
      matchedCount: result.matchedCount,
      discrepancyCount: result.discrepancyCount,
      matchRate: result.matchRate,
    });

    return result;
  }

  public async generateOperationalReport(
    request: GenerateReportRequest
  ): Promise<OperationalReport> {
    logger.info("Generating operational report", {
      reportType: request.reportType,
      date: request.date,
    });

    const metrics = await this.calculateMetrics(request);

    const report = this.reportRepo.create({
      reportDate: request.date,
      reportType: request.reportType,
      loungeId: request.loungeId,
      metrics,
      breakdowns: {
        byBenefitType: metrics.topBenefits,
        byLounge: metrics.loungePerformance,
      },
      trends: {
        utilizationTrend: this.generateTrendData(request),
      },
      insights: this.generateInsights(metrics),
      anomalies: this.detectAnomalies(metrics),
      status: "generated",
    });

    const saved = await this.reportRepo.save(report);
    logger.info("Operational report generated", { reportId: saved.id });
    return saved;
  }

  private async calculateMetrics(
    request: GenerateReportRequest
  ): Promise<OperationalMetrics> {
    let startDate: Date;
    let endDate: Date;
    const baseDate = new Date(request.date);

    if (request.reportType === "daily") {
      startDate = baseDate;
      endDate = baseDate;
    } else if (request.reportType === "weekly") {
      startDate = new Date(baseDate);
      endDate = new Date(baseDate.getTime() + 6 * 24 * 60 * 60 * 1000);
    } else {
      startDate = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
      endDate = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth() + 1,
        0
      );
    }

    const dateFilter = request.loungeId
      ? {
          createdAt: Between(startDate, endDate),
          loungeId: request.loungeId,
        }
      : { createdAt: Between(startDate, endDate) };

    const bookings = await this.bookingRepo.find({ where: dateFilter });
    const verifications = await this.verificationRepo.find({
      where: {
        verificationTime: Between(startDate, endDate),
      },
    });

    const confirmedBookings = bookings.filter(
      (b) =>
        b.status === BookingStatus.CONFIRMED ||
        b.status === BookingStatus.USED
    );
    const cancelledBookings = bookings.filter(
      (b) => b.status === BookingStatus.CANCELLED
    );
    const noShows = bookings.filter(
      (b) => b.status === BookingStatus.EXPIRED
    );

    const benefitCounts = new Map<BenefitType, number>();
    const loungeStats = new Map<
      string,
      { utilization: number; revenue: number; name: string }
    >();

    for (const booking of confirmedBookings) {
      if (booking.benefitType) {
        benefitCounts.set(
          booking.benefitType,
          (benefitCounts.get(booking.benefitType) || 0) + 1
        );
      }

      const loungeKey = booking.loungeId;
      const existing = loungeStats.get(loungeKey) || {
        utilization: 0,
        revenue: 0,
        name: "",
      };
      existing.revenue += booking.totalAmount;
      existing.utilization += 1;
      loungeStats.set(loungeKey, existing);
    }

    const totalBookings = bookings.length;
    const totalRevenue = confirmedBookings.reduce(
      (sum, b) => sum + b.totalAmount,
      0
    );

    const topBenefits = Array.from(benefitCounts.entries())
      .map(([type, count]) => ({
        type,
        count,
        percentage:
          totalBookings > 0 ? (count / totalBookings) * 100 : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const loungePerformance = Array.from(loungeStats.entries()).map(
      ([loungeId, stats]) => ({
        loungeId,
        loungeName: stats.name,
        utilization: stats.utilization,
        revenue: stats.revenue,
      })
    );

    return {
      totalBookings,
      totalVerifications: verifications.length,
      totalCancellations: cancelledBookings.length,
      totalNoShows: noShows.length,
      totalRevenue,
      averageUtilization:
        totalBookings > 0
          ? (confirmedBookings.length / totalBookings) * 100
          : 0,
      peakHour: "14:00",
      topBenefits,
      loungePerformance,
    };
  }

  private generateTrendData(request: GenerateReportRequest): any {
    return {
      dailyBookings: Array.from({ length: 7 }, (_, i) => ({
        day: i,
        count: Math.floor(Math.random() * 50) + 20,
      })),
      hourlyDistribution: Array.from({ length: 24 }, (_, i) => ({
        hour: i,
        count:
          i >= 6 && i <= 22
            ? Math.floor(Math.random() * 30) + 10
            : 0,
      })),
    };
  }

  private generateInsights(metrics: OperationalMetrics): string[] {
    const insights: string[] = [];

    if (metrics.averageUtilization > 80) {
      insights.push(
        `高利用率预警：当前利用率达到 ${metrics.averageUtilization.toFixed(
          1
        )}%，建议增加高峰期容量`
      );
    }

    if (
      metrics.totalBookings > 0 &&
      metrics.totalCancellations / metrics.totalBookings > 0.2
    ) {
      insights.push(
        `取消率较高：${(
          (metrics.totalCancellations / metrics.totalBookings) *
          100
        ).toFixed(1)}%，建议分析取消原因`
      );
    }

    if (metrics.topBenefits.length > 0) {
      insights.push(
        `最受欢迎权益类型：${metrics.topBenefits[0].type}，占比 ${metrics.topBenefits[0].percentage.toFixed(
          1
        )}%`
      );
    }

    return insights;
  }

  private detectAnomalies(
    metrics: OperationalMetrics
  ): OperationalReport["anomalies"] {
    const anomalies: OperationalReport["anomalies"] = [];

    if (metrics.totalBookings > 0) {
      const expectedCancellations = metrics.totalBookings * 0.1;
      if (metrics.totalCancellations > expectedCancellations * 1.5) {
        anomalies.push({
          metric: "cancellation_rate",
          expected: expectedCancellations,
          actual: metrics.totalCancellations,
          deviation:
            (metrics.totalCancellations - expectedCancellations) /
            expectedCancellations,
          severity: "medium",
        });
      }

      const expectedNoShows = metrics.totalBookings * 0.05;
      if (metrics.totalNoShows > expectedNoShows * 2) {
        anomalies.push({
          metric: "no_show_rate",
          expected: expectedNoShows,
          actual: metrics.totalNoShows,
          deviation:
            (metrics.totalNoShows - expectedNoShows) / expectedNoShows,
          severity: "high",
        });
      }
    }

    return anomalies;
  }

  public async getReports(
    startDate: string,
    endDate: string,
    reportType?: string
  ): Promise<OperationalReport[]> {
    const where: any = {
      reportDate: Between(startDate, endDate),
    };
    if (reportType) {
      where.reportType = reportType;
    }

    return this.reportRepo.find({
      where,
      order: { reportDate: "DESC" },
    });
  }

  public async getReport(reportId: string): Promise<OperationalReport> {
    const report = await this.reportRepo.findOne({
      where: { id: reportId },
    });
    if (!report) {
      throw new Error("Report not found");
    }
    return report;
  }

  public async markSettled(settlementId: string): Promise<void> {
    const record = await this.settlementRepo.findOne({
      where: { id: settlementId },
    });
    if (record) {
      record.settlementStatus = "settled";
      await this.settlementRepo.save(record);
    }
  }
}
