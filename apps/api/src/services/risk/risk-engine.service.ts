import { RiskRepository } from "../../repositories/risk.repository.js";
import { BettorProfileService } from "./bettor-profile.service.js";
import { ExposureService } from "./exposure.service.js";
import { OddsQueryService } from "../odds/odds-query.service.js";
import { config } from "../../config.js";
import type { 
  RiskCheckRequest, 
  RiskCheckResponse, 
  RiskAssessment, 
  RiskDecision, 
  RiskFactor, 
  StakeLimit 
} from "@repo/shared";
import { prisma } from "@repo/db";

export class RiskEngineService {
  private riskRepository: RiskRepository;
  private bettorProfileService: BettorProfileService;
  private exposureService: ExposureService;
  private oddsQueryService: OddsQueryService;

  constructor() {
    this.riskRepository = new RiskRepository();
    this.bettorProfileService = new BettorProfileService();
    this.exposureService = new ExposureService();
    this.oddsQueryService = new OddsQueryService();
  }

  /**
   * Evaluate a proposed bet slip against risk rules and compile a decision
   */
  async checkBetSlip(request: RiskCheckRequest): Promise<RiskCheckResponse> {
    const { userId, selections, stakeAmount, betType } = request;
    const proposedStake = Number(stakeAmount);

    // 1. Fetch user's risk profile
    const profile = await this.bettorProfileService.getProfile(userId);

    // 2. Calculate dynamic stake limits for this user
    let baseMaxStake = config.maxStakeDefault; // default 50k KES
    if (profile.isNewUser) {
      baseMaxStake = config.maxStakeNewUser; // default 5k KES
    }

    // Apply multiplier reductions for sharp bettors
    let limitMultiplier = 1.0;
    if (profile.isSharpSuspect) {
      limitMultiplier *= 0.2; // 80% reduction for sharp patterns
    }

    let adjustedMaxStake = baseMaxStake * limitMultiplier;
    let reductionReason: string | null = null;

    if (limitMultiplier < 1.0) {
      reductionReason = `Stake limit reduced due to user risk profile constraints (Multiplier: ${limitMultiplier})`;
    }

    // w1: Stake vs Limit ratio (0.0 - 1.0)
    const stakeVsLimitRatio = Math.min(1.0, proposedStake / adjustedMaxStake);

    // 3. Fetch exposure details for events and selections
    let maxEventExposureRatio = 0.0;
    let maxSelectionExposureRatio = 0.0;

    // Load db selections to trace back to event IDs
    const dbSelections = await prisma.selection.findMany({
      where: {
        id: { in: selections.map(s => s.selectionId) },
      },
      include: {
        market: true,
      },
    });

    const eventIds: string[] = Array.from(
      new Set(dbSelections.map((s: { market: { eventId: string } }) => s.market.eventId))
    );

    for (const eventId of eventIds) {
      const eventExposure = await this.exposureService.getEventExposure(eventId);
      if (eventExposure.exposureRatio > maxEventExposureRatio) {
        maxEventExposureRatio = eventExposure.exposureRatio;
      }
    }

    // Selection exposure ratio (proposed payout vs limit of 50% of event exposure max)
    const selectionMaxPayoutLimit = config.maxEventExposure / 2;
    for (const sel of selections) {
      const dbSel = dbSelections.find((s: any) => s.id === sel.selectionId);
      if (!dbSel) continue;

      const selExposure = await this.exposureService.getSelectionExposure(
        sel.selectionId,
        dbSel.name
      );
      
      const proposedPayout = proposedStake * Number(sel.odds);
      const totalPotentialPayout = Number(selExposure.potentialPayout) + proposedPayout;
      const ratio = Math.min(1.0, totalPotentialPayout / selectionMaxPayoutLimit);
      
      if (ratio > maxSelectionExposureRatio) {
        maxSelectionExposureRatio = ratio;
      }
    }

    // 4. Odds movement velocity ratio (0.0 - 1.0)
    // Measures variance / volatility in raw bookmaker odds snapshots over recent history
    let maxOddsVelocity = 0.0;
    for (const sel of selections) {
      const snapshots = await prisma.oddsSnapshot.findMany({
        where: {
          selectionId: sel.selectionId,
          capturedAt: {
            gte: new Date(Date.now() - 30 * 60 * 1000), // last 30 minutes
          },
        },
        orderBy: { capturedAt: "desc" },
      });

      if (snapshots.length >= 2) {
        const oddsValues = snapshots.map((s: any) => Number(s.odds));
        const highest = Math.max(...oddsValues);
        const lowest = Math.min(...oddsValues);
        const variance = (highest - lowest) / lowest;
        // Map 0-20% variance to 0.0 - 1.0 velocity score
        const velocity = Math.min(1.0, variance / 0.20);
        if (velocity > maxOddsVelocity) {
          maxOddsVelocity = velocity;
        }
      }
    }

    // 5. Calculate composite score based on weights
    // Weights: w1=25, w2=20, w3=20, w4=15, w5=20 (sum = 100)
    const f1: RiskFactor = { name: "stakeVsLimit", rawValue: stakeVsLimitRatio, weight: 25, contribution: stakeVsLimitRatio * 25 };
    const f2: RiskFactor = { name: "eventExposure", rawValue: maxEventExposureRatio, weight: 20, contribution: maxEventExposureRatio * 20 };
    const f3: RiskFactor = { name: "selectionExposure", rawValue: maxSelectionExposureRatio, weight: 20, contribution: maxSelectionExposureRatio * 20 };
    const f4: RiskFactor = { name: "oddsMovementVelocity", rawValue: maxOddsVelocity, weight: 15, contribution: maxOddsVelocity * 15 };
    const f5: RiskFactor = { name: "bettorProfile", rawValue: profile.profileScore, weight: 20, contribution: profile.profileScore * 20 };

    const totalScore = f1.contribution + f2.contribution + f3.contribution + f4.contribution + f5.contribution;
    const roundedScore = Math.round(totalScore);

    // 6. Determine Risk decision
    let decision: RiskDecision = "ACCEPT";
    if (roundedScore > config.riskThresholdFlag) {
      decision = "REJECT";
    } else if (roundedScore > config.riskThresholdReduce) {
      decision = "FLAG";
    } else if (roundedScore > config.riskThresholdAutoAccept) {
      decision = "REDUCE";
    }

    // Apply additional stake reductions if REDUCE decision is made
    if (decision === "REDUCE") {
      // Scale down max stake by up to 50% depending on score
      const scaleDown = 1.0 - ((roundedScore - config.riskThresholdAutoAccept) / (config.riskThresholdReduce - config.riskThresholdAutoAccept)) * 0.5;
      adjustedMaxStake = adjustedMaxStake * scaleDown;
      reductionReason = `Stake limit reduced by risk compilation engine (Score: ${roundedScore})`;
    }

    let canProceed = true;
    let reason = "Bet accepted automatically.";

    if (decision === "REJECT") {
      canProceed = false;
      reason = `Bet rejected: Risk score (${roundedScore}) exceeds allowed threshold.`;
      
      // Log risk flag in database for auditing
      await this.riskRepository.createRiskFlag({
        userId,
        category: "HIGH_RISK_REJECTION",
        severity: 3,
        reason: `Proposed bet slip rejected with risk score of ${roundedScore}. Factors: StakeVsLimit=${stakeVsLimitRatio.toFixed(2)}, EventExp=${maxEventExposureRatio.toFixed(2)}, UserProfile=${profile.profileScore.toFixed(2)}`,
        metadata: { request, score: roundedScore, factors: [f1, f2, f3, f4, f5] },
      });
    } else if (proposedStake > adjustedMaxStake) {
      canProceed = false;
      reason = `Stake amount ${proposedStake} KES exceeds adjusted limit of ${adjustedMaxStake.toFixed(2)} KES.`;
    } else if (decision === "FLAG") {
      reason = "Bet accepted and flagged for review.";
      
      // Log risk flag in database for review
      await this.riskRepository.createRiskFlag({
        userId,
        category: "SUSPICIOUS_BET",
        severity: 2,
        reason: `Bet slip flagged with risk score of ${roundedScore}.`,
        metadata: { request, score: roundedScore },
      });
    } else if (decision === "REDUCE") {
      reason = `Bet accepted with a maximum stake cap of ${adjustedMaxStake.toFixed(2)} KES.`;
    }

    const assessment: RiskAssessment = {
      score: roundedScore,
      decision,
      factors: [f1, f2, f3, f4, f5],
      adjustedMaxStake: decision === "REDUCE" || decision === "FLAG" ? adjustedMaxStake.toFixed(2) : null,
      reason,
      assessedAt: new Date().toISOString(),
    };

    const stakeLimit: StakeLimit = {
      userId,
      baseMaxStake: baseMaxStake.toFixed(2),
      adjustedMaxStake: adjustedMaxStake.toFixed(2),
      reductionReason,
    };

    return {
      assessment,
      stakeLimit,
      canProceed,
    };
  }
}
