import { Pressable, Text, View } from "react-native";
import { render, screen, fireEvent } from "@testing-library/react-native";
import { BetSlipProvider, useBetSlip, type SlipSelection } from "../lib/betslip";

function sel(id: string, eventId: string, odds: number): Omit<SlipSelection, "addedAt"> {
  return { selectionId: id, eventId, odds, homeTeam: "H", awayTeam: "A", league: "L", market: "home", marketName: "Match Winner", isLive: false };
}

const A = sel("a", "e1", 2);
const A2 = sel("a2", "e1", 3); // same event as A → replaces it
const B = sel("b", "e2", 4);

function Probe() {
  const s = useBetSlip();
  return (
    <View>
      <Text testID="count">{s.count}</Text>
      <Text testID="odds">{s.totalOdds.toFixed(2)}</Text>
      <Text testID="ret">{s.potentialReturn.toFixed(2)}</Text>
      <Text testID="valid">{String(s.isValid)}</Text>
      <Pressable testID="add-a" onPress={() => s.addSelection(A)} />
      <Pressable testID="add-a2" onPress={() => s.addSelection(A2)} />
      <Pressable testID="add-b" onPress={() => s.addSelection(B)} />
      <Pressable testID="rm-a" onPress={() => s.removeSelection("a")} />
      <Pressable testID="stake10" onPress={() => s.setStake("10")} />
      <Pressable testID="stake100" onPress={() => s.setStake("100")} />
      <Pressable testID="multi" onPress={() => s.setMode("multi")} />
    </View>
  );
}

function renderProbe() {
  return render(
    <BetSlipProvider>
      <Probe />
    </BetSlipProvider>
  );
}

describe("bet-slip store (mirrors web semantics)", () => {
  it("adds a selection and reflects count + total odds", () => {
    renderProbe();
    fireEvent.press(screen.getByTestId("add-a"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("odds")).toHaveTextContent("2.00");
  });

  it("toggles the same outcome off", () => {
    renderProbe();
    fireEvent.press(screen.getByTestId("add-a"));
    fireEvent.press(screen.getByTestId("add-a"));
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });

  it("replaces a same-event selection (one pick per event)", () => {
    renderProbe();
    fireEvent.press(screen.getByTestId("add-a"));
    fireEvent.press(screen.getByTestId("add-a2"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("odds")).toHaveTextContent("3.00"); // A2 replaced A
  });

  it("removes a selection", () => {
    renderProbe();
    fireEvent.press(screen.getByTestId("add-a"));
    fireEvent.press(screen.getByTestId("add-b"));
    fireEvent.press(screen.getByTestId("rm-a"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
  });

  it("computes potential return from the SHARED calc — multi vs single", () => {
    renderProbe();
    fireEvent.press(screen.getByTestId("add-a")); // odds 2
    fireEvent.press(screen.getByTestId("add-b")); // odds 4 → acca 8
    fireEvent.press(screen.getByTestId("stake100"));
    fireEvent.press(screen.getByTestId("multi"));
    expect(screen.getByTestId("odds")).toHaveTextContent("8.00");
    expect(screen.getByTestId("ret")).toHaveTextContent("800.00"); // 100 * 8
  });

  it("enforces MIN_STAKE 20 in isValid", () => {
    renderProbe();
    fireEvent.press(screen.getByTestId("add-a"));
    fireEvent.press(screen.getByTestId("stake10"));
    expect(screen.getByTestId("valid")).toHaveTextContent("false");
    fireEvent.press(screen.getByTestId("stake100"));
    expect(screen.getByTestId("valid")).toHaveTextContent("true");
  });
});
