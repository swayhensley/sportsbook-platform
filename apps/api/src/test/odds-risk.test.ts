import assert from "node:assert";
import test from "node:test";

// Simulating the compiler mathematics from OddsCompilerService
function compileOddsMath(rawOdds: number[], targetOverround: number): {
  trueProbabilities: number[];
  compiledOdds: number[];
} {
  // 1. Calculate implied probabilities
  const impliedProbs = rawOdds.map(odds => 1 / odds);
  const impliedSum = impliedProbs.reduce((a, b) => a + b, 0);

  // 2. Normalize to get true probabilities (sum = 1.0)
  const trueProbabilities = impliedProbs.map(implied => implied / impliedSum);

  // 3. Apply target overround to get compiled odds
  const compiledOdds = trueProbabilities.map(trueProb => {
    const impliedProb = trueProb * targetOverround;
    const compiled = 1 / impliedProb;
    // Round to 2 decimal places, cap at 1.01
    return Math.max(1.01, Math.round(compiled * 100) / 100);
  });

  return { trueProbabilities, compiledOdds };
}

// Simulating Risk Engine scoring
function calculateRiskScore(factors: {
  stakeVsLimit: number; // 0 - 1
  eventExposure: number; // 0 - 1
  selectionExposure: number; // 0 - 1
  oddsMovementVelocity: number; // 0 - 1
  bettorProfileScore: number; // 0 - 1
}): {
  score: number;
  decision: "ACCEPT" | "REDUCE" | "FLAG" | "REJECT";
} {
  // Weights: w1=25, w2=20, w3=20, w4=15, w5=20 (sum = 100)
  const contribution = 
    factors.stakeVsLimit * 25 +
    factors.eventExposure * 20 +
    factors.selectionExposure * 20 +
    factors.oddsMovementVelocity * 15 +
    factors.bettorProfileScore * 20;

  const score = Math.round(contribution);

  let decision: "ACCEPT" | "REDUCE" | "FLAG" | "REJECT" = "ACCEPT";
  if (score > 80) {
    decision = "REJECT";
  } else if (score > 60) {
    decision = "FLAG";
  } else if (score > 30) {
    decision = "REDUCE";
  }

  return { score, decision };
}

test("Odds Compilation Mathematics", async (t) => {
  await t.test("EPL match compilation (Pinnacle raw: [2.14, 3.47, 4.10]) with 8% house margin", () => {
    const rawPinnacleOdds = [2.14, 3.47, 4.10];
    const targetOverround = 1.08;

    const result = compileOddsMath(rawPinnacleOdds, targetOverround);

    // Verify true probabilities sum to 1.0
    const trueProbSum = result.trueProbabilities.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(trueProbSum - 1.0) < 0.0001, "True probabilities must sum to 1.0");

    // Verify Sportsbook Platform compiled odds match calculations: [1.98, 3.21, 3.79]
    // Pinnacle: 2.14, 3.47, 4.10 -> Sportsbook Platform: 1.98, 3.21, 3.79
    assert.deepStrictEqual(result.compiledOdds, [1.98, 3.21, 3.79]);
  });

  await t.test("Heavy favorite odds compilation ([1.15, 7.50, 18.00]) with 6% house margin", () => {
    const rawOdds = [1.15, 7.50, 18.00];
    const targetOverround = 1.06;

    const result = compileOddsMath(rawOdds, targetOverround);

    const [odds0, odds1, odds2] = result.compiledOdds;
    assert.ok(odds0 !== undefined && odds0 <= 1.15, "Favorite odds must be at most source");
    assert.ok(odds1 !== undefined && odds1 < 7.50, "Draw odds must be lower than source");
    assert.ok(odds2 !== undefined && odds2 < 18.00, "Underdog odds must be lower than source");
  });
});

test("Risk Engine Scoring", async (t) => {
  await t.test("Low risk bet slip should trigger AUTO-ACCEPT", () => {
    const factors = {
      stakeVsLimit: 0.1, // 10% of limit
      eventExposure: 0.05,
      selectionExposure: 0.05,
      oddsMovementVelocity: 0.0,
      bettorProfileScore: 0.1, // clean user profile
    };

    const { score, decision } = calculateRiskScore(factors);

    // Score = 0.1*25 + 0.05*20 + 0.05*20 + 0*15 + 0.1*20 = 2.5 + 1 + 1 + 0 + 2 = 6.5 -> 7
    assert.strictEqual(score, 7);
    assert.strictEqual(decision, "ACCEPT");
  });

  await t.test("Medium stake and standard profile should trigger REDUCE limit", () => {
    const factors = {
      stakeVsLimit: 0.8, // high stake relative to user limit
      eventExposure: 0.2,
      selectionExposure: 0.1,
      oddsMovementVelocity: 0.1,
      bettorProfileScore: 0.3, // slight history
    };

    const { score, decision } = calculateRiskScore(factors);

    // Score = 0.8*25 + 0.2*20 + 0.1*20 + 0.1*15 + 0.3*20 = 20 + 4 + 2 + 1.5 + 6 = 33.5 -> 34
    assert.strictEqual(score, 34);
    assert.strictEqual(decision, "REDUCE");
  });

  await t.test("Flagged activity should trigger FLAG", () => {
    const factors = {
      stakeVsLimit: 0.9,
      eventExposure: 0.8, // high platform exposure on event
      selectionExposure: 0.6,
      oddsMovementVelocity: 0.2,
      bettorProfileScore: 0.5,
    };

    const { score, decision } = calculateRiskScore(factors);

    // Score = 0.9*25 + 0.8*20 + 0.6*20 + 0.2*15 + 0.5*20 = 22.5 + 16 + 12 + 3 + 10 = 63.5 -> 64
    assert.strictEqual(score, 64);
    assert.strictEqual(decision, "FLAG");
  });

  await t.test("Sharp bettor placing max stake on volatile market should trigger REJECT", () => {
    const factors = {
      stakeVsLimit: 1.0, // placing maximum stake
      eventExposure: 0.9, // high event liability
      selectionExposure: 0.9, // high selection liability
      oddsMovementVelocity: 0.8, // rapid price movement
      bettorProfileScore: 0.9, // suspect sharp bettor profile
    };

    const { score, decision } = calculateRiskScore(factors);

    // Score = 1*25 + 0.9*20 + 0.9*20 + 0.8*15 + 0.9*20 = 25 + 18 + 18 + 12 + 18 = 91
    assert.strictEqual(score, 91);
    assert.strictEqual(decision, "REJECT");
  });
});
