import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import BonusBalanceLine, { hasVisibleBonus } from "./BonusBalanceLine";

describe("BonusBalanceLine — bonus shown separately, hidden when empty (item 1)", () => {
  it("renders the bonus amount as its own line (never summed into cash)", () => {
    render(<BonusBalanceLine bonusAmount="300.00" />);
    const line = screen.getByTestId("bonus-balance-line");
    expect(line).toBeInTheDocument();
    expect(line).toHaveTextContent("Bonus");
    expect(line).toHaveTextContent("KES 300.00");
  });

  it("is hidden when bonusAmount is 0 and there is no live grant", () => {
    render(<BonusBalanceLine bonusAmount="0.00" hasLiveGrant={false} />);
    expect(screen.queryByTestId("bonus-balance-line")).not.toBeInTheDocument();
  });

  it("still shows a 0 bucket when a live grant exists (drained mid-wagering)", () => {
    render(<BonusBalanceLine bonusAmount="0.00" hasLiveGrant={true} />);
    expect(screen.getByTestId("bonus-balance-line")).toBeInTheDocument();
  });

  it("hasVisibleBonus: > 0 OR live grant", () => {
    expect(hasVisibleBonus("300.00", false)).toBe(true);
    expect(hasVisibleBonus("0.00", true)).toBe(true);
    expect(hasVisibleBonus("0.00", false)).toBe(false);
    expect(hasVisibleBonus(null, false)).toBe(false);
  });
});
