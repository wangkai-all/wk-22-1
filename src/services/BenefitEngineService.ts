import { Repository } from "typeorm";
import { AppDataSource } from "../config/database";
import { BenefitRule } from "../models/BenefitRule";
import { BenefitAccount } from "../models/BenefitAccount";
import { Lounge } from "../models/Lounge";
import { BenefitType, BENEFIT_PRIORITY, CHILD_AGE_LIMIT, MAX_COMPANIONS } from "../config/constants";
import {
  BenefitEligibilityCheckRequest,
  BenefitResult,
  BenefitStackResult,
  BenefitDeductRequest,
  BenefitDeductResult,
  FlightDetails,
  CardDetails,
} from "../dto/benefit.dto";
import { BenefitNotEligibleError, NotFoundError } from "../utils/errors";
import logger from "../config/logger";

export class BenefitEngineService {
  private benefitRuleRepo: Repository<BenefitRule>;
  private benefitAccountRepo: Repository<BenefitAccount>;
  private loungeRepo: Repository<Lounge>;

  constructor() {
    this.benefitRuleRepo = AppDataSource.getRepository(BenefitRule);
    this.benefitAccountRepo = AppDataSource.getRepository(BenefitAccount);
    this.loungeRepo = AppDataSource.getRepository(Lounge);
  }

  public async checkEligibility(request: BenefitEligibilityCheckRequest): Promise<BenefitStackResult> {
    logger.info("Checking benefit eligibility", { userId: request.userId, loungeId: request.loungeId });

    const lounge = await this.loungeRepo.findOne({ where: { id: request.loungeId } });
    if (!lounge) {
      throw new NotFoundError("Lounge not found");
    }

    const eligibleBenefits: BenefitResult[] = [];

    if (request.flightDetails) {
      const cabinBenefit = await this.checkCabinClassEligibility(request.flightDetails, request.loungeId);
      if (cabinBenefit) eligibleBenefits.push(cabinBenefit);

      const allianceBenefit = await this.checkAllianceEligibility(request.flightDetails, request.loungeId);
      if (allianceBenefit) eligibleBenefits.push(allianceBenefit);
    }

    if (request.cardDetails) {
      const creditCardBenefit = await this.checkCreditCardEligibility(request.cardDetails, request.userId, request.loungeId);
      if (creditCardBenefit) eligibleBenefits.push(creditCardBenefit);

      const bankCardBenefit = await this.checkBankCardEligibility(request.cardDetails, request.userId, request.loungeId);
      if (bankCardBenefit) eligibleBenefits.push(bankCardBenefit);
    }

    const membershipBenefit = await this.checkMembershipEligibility(request.userId, request.loungeId);
    if (membershipBenefit) eligibleBenefits.push(membershipBenefit);

    if (eligibleBenefits.length === 0) {
      return this.buildNoBenefitResult(request, lounge);
    }

    return this.stackBenefits(eligibleBenefits, request, lounge);
  }

  private async checkCabinClassEligibility(
    flight: FlightDetails,
    loungeId: string
  ): Promise<BenefitResult | null> {
    const rules = await this.benefitRuleRepo.find({
      where: {
        benefitType: BenefitType.CABIN_CLASS,
        cabinClass: flight.cabinClass,
        loungeId,
      },
    });

    for (const rule of rules) {
      if (!rule.airlineCode || rule.airlineCode === flight.airlineCode) {
        if (this.isRuleValidNow(rule)) {
          return {
            eligible: true,
            benefitType: BenefitType.CABIN_CLASS,
            benefitRuleId: rule.id,
            priority: rule.priority,
            maxCompanions: rule.maxCompanions,
            maxFreeChildren: rule.maxFreeChildren,
            stackable: rule.stackable,
            requiresVerification: rule.requiresVerification,
            remainingUses: rule.maxUsageLimit,
            conditions: rule.conditions,
          };
        }
      }
    }

    return null;
  }

  private async checkAllianceEligibility(
    flight: FlightDetails,
    loungeId: string
  ): Promise<BenefitResult | null> {
    if (flight.alliance === "none") return null;

    const rules = await this.benefitRuleRepo.find({
      where: {
        benefitType: BenefitType.AIRLINE_ALLIANCE,
        airlineAlliance: flight.alliance,
        loungeId,
      },
    });

    for (const rule of rules) {
      if (this.isRuleValidNow(rule)) {
        return {
          eligible: true,
          benefitType: BenefitType.AIRLINE_ALLIANCE,
          benefitRuleId: rule.id,
          priority: rule.priority,
          maxCompanions: rule.maxCompanions,
          maxFreeChildren: rule.maxFreeChildren,
          stackable: rule.stackable,
          requiresVerification: rule.requiresVerification,
          remainingUses: rule.maxUsageLimit,
          conditions: rule.conditions,
        };
      }
    }

    return null;
  }

  private async checkCreditCardEligibility(
    card: CardDetails,
    userId: string,
    loungeId: string
  ): Promise<BenefitResult | null> {
    const rules = await this.benefitRuleRepo.find({
      where: {
        benefitType: BenefitType.CREDIT_CARD,
        cardBrand: card.cardBrand,
        cardLevel: card.cardLevel,
        cardIssuer: card.cardIssuer,
        loungeId,
      },
    });

    for (const rule of rules) {
      if (this.isRuleValidNow(rule)) {
        const account = await this.getOrCreateBenefitAccount(userId, rule, card);
        if (account && account.isActive && this.hasRemainingUses(account, rule)) {
          return {
            eligible: true,
            benefitType: BenefitType.CREDIT_CARD,
            benefitRuleId: rule.id,
            benefitAccountId: account.id,
            priority: rule.priority,
            maxCompanions: rule.maxCompanions,
            maxFreeChildren: rule.maxFreeChildren,
            stackable: rule.stackable,
            requiresVerification: rule.requiresVerification,
            remainingUses: account.remainingUses,
            conditions: rule.conditions,
          };
        }
      }
    }

    return null;
  }

  private async checkBankCardEligibility(
    card: CardDetails,
    userId: string,
    loungeId: string
  ): Promise<BenefitResult | null> {
    const rules = await this.benefitRuleRepo.find({
      where: {
        benefitType: BenefitType.BANK_CARD,
        cardIssuer: card.cardIssuer,
        cardLevel: card.cardLevel,
        loungeId,
      },
    });

    for (const rule of rules) {
      if (this.isRuleValidNow(rule)) {
        const account = await this.getOrCreateBenefitAccount(userId, rule, card);
        if (account && account.isActive && this.hasRemainingUses(account, rule)) {
          return {
            eligible: true,
            benefitType: BenefitType.BANK_CARD,
            benefitRuleId: rule.id,
            benefitAccountId: account.id,
            priority: rule.priority,
            maxCompanions: rule.maxCompanions,
            maxFreeChildren: rule.maxFreeChildren,
            stackable: rule.stackable,
            requiresVerification: rule.requiresVerification,
            remainingUses: account.remainingUses,
            conditions: rule.conditions,
          };
        }
      }
    }

    return null;
  }

  private async checkMembershipEligibility(
    userId: string,
    loungeId: string
  ): Promise<BenefitResult | null> {
    const account = await this.benefitAccountRepo.findOne({
      where: { userId, benefitType: BenefitType.MEMBERSHIP, isActive: true },
    });

    if (!account) return null;

    const rule = await this.benefitRuleRepo.findOne({
      where: { id: account.benefitRuleId, loungeId },
    });

    if (!rule || !this.isRuleValidNow(rule)) return null;

    if (!this.hasRemainingUses(account, rule)) return null;

    return {
      eligible: true,
      benefitType: BenefitType.MEMBERSHIP,
      benefitRuleId: rule.id,
      benefitAccountId: account.id,
      priority: rule.priority,
      maxCompanions: rule.maxCompanions,
      maxFreeChildren: rule.maxFreeChildren,
      stackable: rule.stackable,
      requiresVerification: rule.requiresVerification,
      remainingUses: account.remainingUses,
      conditions: rule.conditions,
    };
  }

  private stackBenefits(
    benefits: BenefitResult[],
    request: BenefitEligibilityCheckRequest,
    lounge: Lounge
  ): BenefitStackResult {
    const sortedBenefits = benefits.sort((a, b) => a.priority - b.priority);

    const primaryBenefit = sortedBenefits[0];
    const stackableBenefits = sortedBenefits.filter(
      (b, i) => i > 0 && b.stackable
    );

    const warnings: string[] = [];
    let totalCompanionsAllowed = primaryBenefit.maxCompanions;
    let totalChildrenAllowed = primaryBenefit.maxFreeChildren;
    let totalValue = 1;

    for (const benefit of stackableBenefits) {
      totalCompanionsAllowed = Math.min(
        totalCompanionsAllowed + benefit.maxCompanions,
        MAX_COMPANIONS
      );
      totalChildrenAllowed = Math.min(
        totalChildrenAllowed + benefit.maxFreeChildren,
        3
      );
      totalValue++;
    }

    if (request.companionCount > totalCompanionsAllowed) {
      warnings.push(
        `超出同行人限制：最多允许 ${totalCompanionsAllowed} 位同行人，请求 ${request.companionCount} 位`
      );
    }

    const freeChildren = request.childAges.filter(
      (age) => age <= CHILD_AGE_LIMIT
    ).length;
    if (freeChildren > totalChildrenAllowed) {
      warnings.push(
        `超出免费儿童限制：最多允许 ${totalChildrenAllowed} 位免费儿童，符合条件 ${freeChildren} 位`
      );
    }

    const nonStackableCount = sortedBenefits.filter(
      (b, i) => i > 0 && !b.stackable
    ).length;
    if (nonStackableCount > 0) {
      warnings.push(
        `${nonStackableCount} 项权益不可叠加，已按优先级使用最高优先级权益`
      );
    }

    return {
      primaryBenefit,
      secondaryBenefits: stackableBenefits,
      totalBenefits: totalValue,
      totalCompanionsAllowed,
      totalChildrenAllowed,
      totalValue,
      warnings,
    };
  }

  private buildNoBenefitResult(request: BenefitEligibilityCheckRequest, lounge: Lounge): BenefitStackResult {
    return {
      primaryBenefit: {
        eligible: false,
        benefitType: BenefitType.PAID,
        benefitRuleId: "",
        priority: BENEFIT_PRIORITY[BenefitType.PAID],
        maxCompanions: MAX_COMPANIONS,
        maxFreeChildren: lounge.childPolicy?.freeChildCount || 1,
        stackable: false,
        requiresVerification: false,
        remainingUses: -1,
      },
      secondaryBenefits: [],
      totalBenefits: 0,
      totalCompanionsAllowed: MAX_COMPANIONS,
      totalChildrenAllowed: lounge.childPolicy?.freeChildCount || 1,
      totalValue: 0,
      warnings: ["未找到可用权益，需付费使用"],
    };
  }

  public async deductBenefit(request: BenefitDeductRequest): Promise<BenefitDeductResult> {
    const account = await this.benefitAccountRepo.findOne({
      where: { id: request.benefitAccountId, userId: request.userId },
    });

    if (!account) {
      throw new NotFoundError("Benefit account not found");
    }

    if (!account.isActive) {
      throw new BenefitNotEligibleError("Benefit account is inactive");
    }

    const beforeBalance = account.remainingUses;
    const totalDeduction = request.usageCount + request.companionCount + request.childCount;

    if (account.remainingUses !== -1 && account.remainingUses < totalDeduction) {
      throw new BenefitNotEligibleError("Insufficient benefit balance");
    }

    if (account.remainingUses !== -1) {
      account.remainingUses -= totalDeduction;
    }

    account.totalUsage += totalDeduction;
    account.monthlyUsage += totalDeduction;
    account.lastUsedAt = new Date();

    await this.benefitAccountRepo.save(account);

    logger.info("Benefit deducted", {
      accountId: account.id,
      beforeBalance,
      afterBalance: account.remainingUses,
      deducted: totalDeduction,
    });

    return {
      success: true,
      beforeBalance,
      afterBalance: account.remainingUses,
      deducted: totalDeduction,
    };
  }

  public async refundBenefit(
    accountId: string,
    amount: number
  ): Promise<void> {
    const account = await this.benefitAccountRepo.findOne({
      where: { id: accountId },
    });

    if (!account) {
      throw new NotFoundError("Benefit account not found");
    }

    if (account.remainingUses !== -1) {
      account.remainingUses += amount;
    }

    account.totalUsage = Math.max(0, account.totalUsage - amount);
    account.monthlyUsage = Math.max(0, account.monthlyUsage - amount);

    await this.benefitAccountRepo.save(account);

    logger.info("Benefit refunded", { accountId, amount, newBalance: account.remainingUses });
  }

  private async getOrCreateBenefitAccount(
    userId: string,
    rule: BenefitRule,
    card: CardDetails
  ): Promise<BenefitAccount | null> {
    let account = await this.benefitAccountRepo.findOne({
      where: {
        userId,
        benefitType: rule.benefitType,
        cardNumber: card.cardNumber,
      },
    });

    if (!account) {
      account = this.benefitAccountRepo.create({
        userId,
        benefitType: rule.benefitType,
        benefitRuleId: rule.id,
        cardNumber: card.cardNumber,
        cardHolderName: card.cardHolderName,
        remainingUses: rule.maxUsageLimit,
        isActive: true,
        validity: {
          startDate: rule.validity?.startDate,
          endDate: rule.validity?.endDate,
        },
      });

      await this.benefitAccountRepo.save(account);
    }

    return account;
  }

  private isRuleValidNow(rule: BenefitRule): boolean {
    if (!rule.validity) return true;

    const now = new Date();
    if (rule.validity.startDate && now < rule.validity.startDate) return false;
    if (rule.validity.endDate && now > rule.validity.endDate) return false;

    if (rule.validity.daysOfWeek) {
      const dayOfWeek = now.getDay();
      if (!rule.validity.daysOfWeek.includes(dayOfWeek)) return false;
    }

    return true;
  }

  private hasRemainingUses(account: BenefitAccount, rule: BenefitRule): boolean {
    if (account.remainingUses === -1) return true;
    if (account.remainingUses <= 0) return false;

    const now = new Date();
    if (account.lastUsedAt && this.isSameMonth(account.lastUsedAt, now)) {
      if (account.monthlyUsage >= rule.maxUsagePerMonth) return false;
    }

    return true;
  }

  private isSameMonth(date1: Date, date2: Date): boolean {
    return (
      date1.getFullYear() === date2.getFullYear() &&
      date1.getMonth() === date2.getMonth()
    );
  }

  public async getUserBenefits(userId: string): Promise<BenefitAccount[]> {
    return this.benefitAccountRepo.find({
      where: { userId, isActive: true },
      order: { createdAt: "DESC" },
    });
  }

  public async getBenefitRules(loungeId?: string): Promise<BenefitRule[]> {
    const where = loungeId ? { loungeId } : {};
    return this.benefitRuleRepo.find({ where, order: { priority: "ASC" } });
  }

  public async createBenefitRule(ruleData: Partial<BenefitRule>): Promise<BenefitRule> {
    const rule = this.benefitRuleRepo.create(ruleData);
    return this.benefitRuleRepo.save(rule);
  }
}
