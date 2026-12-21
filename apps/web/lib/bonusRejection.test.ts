import { describe, it, expect } from "vitest";
import { mapPlacementRejection, GENERIC_REJECTION } from "./bonusRejection";

describe("mapPlacementRejection — code → copy with details-values interpolated", () => {
  it("BONUS_STAKE_EXCEEDS interpolates stake + bonusBalance from details", () => {
    const copy = mapPlacementRejection("BONUS_STAKE_EXCEEDS", {
      stake: "400.00",
      bonusBalance: "300.00",
    });
    expect(copy).toBe(
      "Your stake of KES 400.00 exceeds your bonus balance of KES 300.00. " +
        "Stake within your bonus — it's used before cash."
    );
  });

  it("BONUS_MIN_ODDS interpolates minOdds + totalOdds from details", () => {
    const copy = mapPlacementRejection("BONUS_MIN_ODDS", {
      totalOdds: "1.20",
      minOdds: "1.50",
    });
    expect(copy).toBe(
      "Bonus bets need total odds of at least 1.50 — your slip is at 1.20. " +
        "Add selections or pick higher odds."
    );
  });

  it("INSUFFICIENT_FUNDS uses available from details when present", () => {
    expect(
      mapPlacementRejection("INSUFFICIENT_FUNDS", { available: "250.00", required: "400.00" })
    ).toBe("Insufficient balance — you have KES 250.00. Lower your stake or deposit to continue.");
  });

  it("INSUFFICIENT_FUNDS falls back to generic wording when available is absent", () => {
    expect(mapPlacementRejection("INSUFFICIENT_FUNDS", {})).toBe(
      "Insufficient balance. Lower your stake or deposit to continue."
    );
  });

  it("uses client-state fallback ONLY when details are missing/invalid", () => {
    // details absent → bonusBalance comes from the fallback, stake unknown → em dash
    const copy = mapPlacementRejection("BONUS_STAKE_EXCEEDS", undefined, {
      bonusBalance: "300.00",
    });
    expect(copy).toContain("bonus balance of KES 300.00");
    expect(copy).toContain("Your stake of KES —");
  });

  it("prefers authoritative details over the fallback", () => {
    const copy = mapPlacementRejection(
      "BONUS_STAKE_EXCEEDS",
      { stake: "400.00", bonusBalance: "300.00" },
      { bonusBalance: "999.99" }
    );
    expect(copy).toContain("bonus balance of KES 300.00");
    expect(copy).not.toContain("999.99");
  });

  it("unmapped codes get the safe generic (never silent)", () => {
    expect(mapPlacementRejection("SOME_OTHER_CODE", {})).toBe(GENERIC_REJECTION);
  });
});
