/* ─────────────────────────────────────────────
   Sportsbook Platform — Risk Engine Types
   
   Types for the risk management pipeline.
   Bounded context: Risk
   Owns: RiskFlag, BettorProfile, StakeLimit
   ───────────────────────────────────────────── */

// ── Risk Scoring ──

/** Individual factor contribution to the risk score */
export type RiskFactor = {
  name: string;
  /** Raw value (0–1) */
  rawValue: number;
  /** Weight applied */
  weight: number;
  /** Weighted contribution to total score */
  contribution: number;
};

/** Risk decision after scoring */
export type RiskDecision =
  | "ACCEPT"        // Score 0–30: auto-accept
  | "REDUCE"        // Score 31–60: accept with reduced max stake
  | "FLAG"          // Score 61–80: accept but flag for review
  | "REJECT";       // Score 81–100: reject the bet

/** Complete risk assessment for a bet slip */
export type RiskAssessment = {
  /** Composite score 0–100 */
  score: number;
  /** Decision based on score */
  decision: RiskDecision;
  /** Breakdown of each factor */
  factors: RiskFactor[];
  /** If decision is REDUCE, this is the adjusted max stake */
  adjustedMaxStake: string | null;
  /** Human-readable reason */
  reason: string;
  /** Timestamp */
  assessedAt: string;
};

// ── Risk Configuration ──

/** Configurable risk thresholds */
export type RiskThresholds = {
  autoAcceptMax: number;   // Score below this → ACCEPT
  reduceMax: number;       // Score below this → REDUCE
  flagMax: number;         // Score below this → FLAG
  /** Above flagMax → REJECT */
};

/** Risk factor weights (must sum to 100) */
export type RiskWeights = {
  stakeVsLimit: number;        // w1: how close to max stake
  eventExposure: number;       // w2: platform exposure on event
  selectionExposure: number;   // w3: liability on specific outcome
  oddsMovementVelocity: number;// w4: odds movement speed
  bettorProfile: number;       // w5: user historical risk
};

// ── Bettor Profile ──

/** Aggregated betting metrics for risk assessment */
export type BettorRiskProfile = {
  userId: string;
  /** Total bets placed (lifetime) */
  totalBets: number;
  /** Win rate as decimal (0–1) */
  winRate: number;
  /** Average stake in KES */
  avgStake: string;
  /** Maximum single stake in KES */
  maxStake: string;
  /** Days since first bet */
  accountAgeDays: number;
  /** Is the account in the "new user" period (first 30 days)? */
  isNewUser: boolean;
  /** Normalized risk score for this user (0–1) */
  profileScore: number;
  /** Top sport by volume */
  primarySport: string | null;
  /** Whether the user shows sharp bettor patterns */
  isSharpSuspect: boolean;
  /** Last updated */
  updatedAt: string;
};

// ── Exposure ──

/** Platform liability snapshot for an event */
export type EventExposure = {
  eventId: string;
  /** Total potential payout if each selection wins */
  selectionExposures: SelectionExposure[];
  /** Maximum liability across all outcomes */
  maxLiability: string;
  /** Total stakes collected for this event */
  totalStakes: string;
  /** Ratio of maxLiability to configured max (0–1) */
  exposureRatio: number;
};

/** Liability on a specific selection */
export type SelectionExposure = {
  selectionId: string;
  selectionName: string;
  /** Total potential payout if this selection wins */
  potentialPayout: string;
  /** Number of bets on this selection */
  betCount: number;
  /** Total staked on this selection */
  totalStaked: string;
};

// ── Stake Limits ──

/** Dynamic stake limit for a user + event tier combination */
export type StakeLimit = {
  userId: string;
  /** Base max stake for this tier */
  baseMaxStake: string;
  /** Adjusted max stake after risk assessment */
  adjustedMaxStake: string;
  /** Reason for any reduction */
  reductionReason: string | null;
};

// ── Risk Check Request/Response (for the API route) ──

export type RiskCheckRequest = {
  userId: string;
  /** Selections in the bet slip */
  selections: {
    selectionId: string;
    odds: string;
  }[];
  /** Proposed stake */
  stakeAmount: string;
  /** Bet type */
  betType: "SINGLE" | "ACCUMULATOR";
};

export type RiskCheckResponse = {
  assessment: RiskAssessment;
  stakeLimit: StakeLimit;
  /** Whether the bet can proceed */
  canProceed: boolean;
};
