import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import BonusGrantCard, { wageringPercent } from "./BonusGrantCard";
import type { BonusGrantSummaryParsed } from "@/lib/schemas/bonus";

const grant = (over: Partial<BonusGrantSummaryParsed> = {}): BonusGrantSummaryParsed => ({
  status: "WAGERING",
  amount: "300.00",
  wageringProgress: "450.00",
  wageringRequired: "1500.00",
  minOdds: "1.50",
  expiresAt: "2026-08-01T12:00:00.000Z",
  ...over,
});

describe("BonusGrantCard — progress math + terms (item 2)", () => {
  it("shows wagered X of Y and the min-odds term + expiry", () => {
    render(<BonusGrantCard grant={grant()} />);
    const card = screen.getByTestId("bonus-grant-card");
    expect(card).toHaveTextContent("KES 450.00");
    expect(card).toHaveTextContent("KES 1,500.00");
    expect(card).toHaveTextContent("Bets at odds ≥ 1.50 count toward your bonus.");
    expect(card).toHaveTextContent(/Expires/);
  });

  it("progress bar width = progress / required", () => {
    render(<BonusGrantCard grant={grant()} />);
    // 450 / 1500 = 30%
    expect(screen.getByTestId("bonus-progress-bar")).toHaveStyle({ width: "30%" });
  });

  it("wageringPercent clamps to 0–100 and guards divide-by-zero", () => {
    expect(wageringPercent("450.00", "1500.00")).toBe(30);
    expect(wageringPercent("2000", "1500")).toBe(100); // over-100 clamps
    expect(wageringPercent("0", "0")).toBe(0); // required 0 → 0, no NaN
    expect(wageringPercent("-5", "1500")).toBe(0); // negative clamps
  });

  it("renders the grant status pill", () => {
    render(<BonusGrantCard grant={grant({ status: "ACTIVE", wageringProgress: "0.00" })} />);
    expect(screen.getByTestId("bonus-grant-card")).toHaveTextContent("ACTIVE");
    expect(screen.getByTestId("bonus-progress-bar")).toHaveStyle({ width: "0%" });
  });
});
