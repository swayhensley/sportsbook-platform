import { RiskRepository } from "../../repositories/risk.repository.js";
import { redis } from "../../redis.js";
import type { BettorRiskProfile } from "@repo/shared";

export class BettorProfileService {
  private riskRepository: RiskRepository;

  constructor() {
    this.riskRepository = new RiskRepository();
  }

  /**
   * Fetch a user's bettor risk profile, resolving from Redis cache if available
   */
  async getProfile(userId: string): Promise<BettorRiskProfile> {
    const cacheKey = `risk:profile:${userId}`;

    if (redis) {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as BettorRiskProfile;
      }
    }

    // Cache miss -> Compute profile
    const profile = await this.riskRepository.getBettorProfile(userId);
    if (!profile) {
      // Return a default baseline profile if user has no data yet
      const defaultProfile: BettorRiskProfile = {
        userId,
        totalBets: 0,
        winRate: 0,
        avgStake: "0.00",
        maxStake: "0.00",
        accountAgeDays: 1,
        isNewUser: true,
        profileScore: 0.1,
        primarySport: null,
        isSharpSuspect: false,
        updatedAt: new Date().toISOString(),
      };
      return defaultProfile;
    }

    // Cache computed profile for 1 hour (3600 seconds)
    if (redis) {
      await redis.setex(cacheKey, 3600, JSON.stringify(profile));
    }

    return profile;
  }

  /**
   * Invalidate a user's cached profile (e.g. after a bet settlements or new flags)
   */
  async invalidateProfile(userId: string): Promise<void> {
    if (redis) {
      await redis.del(`risk:profile:${userId}`);
    }
  }
}
