import { render, screen } from "@testing-library/react-native";
import { COVERED_SPORTS } from "@repo/shared";
import { OddsRow } from "../components/OddsRow";
import { BalancePill } from "../components/BalancePill";

/**
 * Smoke render test — proves the app renders and that the shared contract is
 * consumable (ADR-0008 §3). Not a device build; a fast JS render in CI.
 */
describe("mobile scaffold smoke", () => {
  it("renders a mock odds row with 2-dp odds", () => {
    render(
      <OddsRow
        home="Gor Mahia"
        away="AFC Leopards"
        odds={{ home: 2.1, draw: 3.25, away: 3.4 }}
      />
    );
    expect(screen.getByText("Gor Mahia")).toBeTruthy();
    // Odds formatted to 2 decimal places (CLAUDE.md §7).
    expect(screen.getByText("2.10")).toBeTruthy();
    expect(screen.getByText("3.25")).toBeTruthy();
  });

  it("renders a KES balance in the en-KE currency format", () => {
    render(<BalancePill amount={1250} />);
    expect(screen.getByText(/KES\s?1,250\.00/)).toBeTruthy();
  });

  it("can consume the shared FE/BE contract (@repo/shared)", () => {
    expect(COVERED_SPORTS.length).toBeGreaterThan(0);
  });
});
