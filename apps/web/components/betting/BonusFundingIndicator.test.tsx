import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import BonusFundingIndicator, { isBonusFunded } from "./BonusFundingIndicator";

describe("BonusFundingIndicator — shows/hides across the stake threshold (item 4)", () => {
  it("shows when a live grant exists and stake ≤ bonusAmount", () => {
    render(<BonusFundingIndicator stake={200} bonusAmount="300.00" hasLiveGrant={true} />);
    expect(screen.getByTestId("bonus-funding-indicator")).toHaveTextContent("Paying with bonus");
  });

  it("shows exactly at the threshold (stake === bonusAmount)", () => {
    render(<BonusFundingIndicator stake={300} bonusAmount="300.00" hasLiveGrant={true} />);
    expect(screen.getByTestId("bonus-funding-indicator")).toBeInTheDocument();
  });

  it("flips OFF the moment stake exceeds bonusAmount (the disappearing IS the warning)", () => {
    render(<BonusFundingIndicator stake={300.01} bonusAmount="300.00" hasLiveGrant={true} />);
    expect(screen.queryByTestId("bonus-funding-indicator")).not.toBeInTheDocument();
  });

  it("hidden when there is no live grant, even if stake fits", () => {
    render(<BonusFundingIndicator stake={100} bonusAmount="300.00" hasLiveGrant={false} />);
    expect(screen.queryByTestId("bonus-funding-indicator")).not.toBeInTheDocument();
  });

  it("hidden at zero stake", () => {
    render(<BonusFundingIndicator stake={0} bonusAmount="300.00" hasLiveGrant={true} />);
    expect(screen.queryByTestId("bonus-funding-indicator")).not.toBeInTheDocument();
  });

  it("isBonusFunded threshold logic", () => {
    expect(isBonusFunded(200, "300.00", true)).toBe(true);
    expect(isBonusFunded(300, "300.00", true)).toBe(true);
    expect(isBonusFunded(300.01, "300.00", true)).toBe(false);
    expect(isBonusFunded(200, "300.00", false)).toBe(false);
    expect(isBonusFunded(0, "300.00", true)).toBe(false);
  });
});
