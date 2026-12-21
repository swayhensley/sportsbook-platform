import { prisma, RiskFlag, RiskFlagStatus, User, BetSlip, BetStatus } from "@repo/db";
import type { BettorRiskProfile } from "@repo/shared";

export class RiskRepository {
  /**
   * Create a new RiskFlag record for a user
   */
  async createRiskFlag(data: {
    userId: string;
    category: string;
    severity: number;
    reason: string;
    metadata?: any;
  }): Promise<RiskFlag> {
    return prisma.riskFlag.create({
      data: {
        userId: data.userId,
        category: data.category,
        severity: data.severity,
        reason: data.reason,
        status: RiskFlagStatus.OPEN,
        metadata: data.metadata || {},
      },
    });
  }

  /**
   * Fetch all risk flags for a user
   */
  async getUserRiskFlags(userId: string): Promise<RiskFlag[]> {
    return prisma.riskFlag.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Compute bettor risk profile dynamically based on betting and flagging history
   */
  async getBettorProfile(userId: string): Promise<BettorRiskProfile | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        riskFlags: true,
      },
    });

    if (!user) {
      return null;
    }

    const accountAgeDays = Math.max(
      1,
      Math.floor((Date.now() - user.createdAt.getTime()) / (1000 * 60 * 60 * 24))
    );

    const isNewUser = accountAgeDays <= 30;

    // Fetch user's betting history metrics
    const betSlips = await prisma.betSlip.findMany({
      where: { userId },
    });

    const totalBets = betSlips.length;
    
    // Calculate win rate: WON / (WON + LOST)
    const resolvedBets = betSlips.filter((b: BetSlip) => b.status === BetStatus.WON || b.status === BetStatus.LOST);
    const winRate = resolvedBets.length > 0 
      ? resolvedBets.filter((b: BetSlip) => b.status === BetStatus.WON).length / resolvedBets.length 
      : 0;

    let totalStaked = 0;
    let maxStake = 0;

    for (const bet of betSlips) {
      const stake = Number(bet.stakeAmount);
      totalStaked += stake;
      if (stake > maxStake) {
        maxStake = stake;
      }
    }

    const avgStake = totalBets > 0 ? (totalStaked / totalBets) : 0;

    // Analyze risk flags for sharp bettor indications
    const openFlags = user.riskFlags.filter((f: RiskFlag) => f.status === RiskFlagStatus.OPEN);
    const hasSharpFlags = openFlags.some((f: RiskFlag) => f.category === "SHARP" || f.category === "ARBITRAGE");
    
    // Heuristic for sharp suspect: win rate > 65% with at least 15 bets, or has active arbitrage flag
    const isSharpSuspect = hasSharpFlags || (totalBets >= 15 && winRate >= 0.65);

    // Profile score calculation (0.0 to 1.0)
    // Increases with: high win rate, high stake variance, open risk flags, new account activity
    let profileScore = 0.1; // base baseline

    if (isNewUser) profileScore += 0.1;
    if (isSharpSuspect) profileScore += 0.4;
    if (winRate > 0.6) profileScore += 0.2;
    if (avgStake > 10000) profileScore += 0.2; // High-roller indicator
    
    // Cap at 1.0
    profileScore = Math.min(1.0, profileScore);

    return {
      userId,
      totalBets,
      winRate,
      avgStake: avgStake.toFixed(2),
      maxStake: maxStake.toFixed(2),
      accountAgeDays,
      isNewUser,
      profileScore,
      primarySport: "soccer", // Hardcoded default, could be computed by grouping bets
      isSharpSuspect,
      updatedAt: new Date().toISOString(),
    };
  }
}
