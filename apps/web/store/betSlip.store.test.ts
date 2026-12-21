import { it, expect, beforeEach, vi } from "vitest";
import type { Selection } from "@repo/shared";
import {
  useBetSlipStore,
  accaOdds,
  potentialReturn,
  applyStaleCheck,
  STALE_MS,
} from "./betSlip.store";

// ── Helpers ───────────────────────────────────────────────────────────────────

let selCounter = 0;

function makeSelection(overrides?: Partial<Selection>): Omit<Selection, "addedAt"> {
  selCounter++;
  return {
    selectionId: `sel-${selCounter}`,
    eventId: `evt-${selCounter}`,
    odds: 2.0,
    homeTeam: "Home FC",
    awayTeam: "Away FC",
    league: "Kenya Premier League",
    market: "home",
    marketName: "Match Winner",
    isLive: false,
    ...overrides,
  };
}

function resetStore() {
  useBetSlipStore.setState({
    selections: [],
    stake: null,
    stakeInput: "",
    betType: "single",
    isOpen: false,
    error: null,
  });
  localStorage.clear();
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  selCounter = 0;
  resetStore();
});

// 1 — add
it("adds a selection to an empty slip and opens the slip", () => {
  const { addSelection } = useBetSlipStore.getState();
  addSelection(makeSelection());

  const { selections, isOpen, error } = useBetSlipStore.getState();
  expect(selections).toHaveLength(1);
  expect(isOpen).toBe(true);
  expect(error).toBeNull();
});

// 2 — replace by eventId
it("replaces an existing selection when the same eventId is added with a different outcome", () => {
  const { addSelection } = useBetSlipStore.getState();
  addSelection(makeSelection({ eventId: "evt-match1", selectionId: "sel-home" }));
  addSelection(makeSelection({ eventId: "evt-match1", selectionId: "sel-away" }));

  const { selections } = useBetSlipStore.getState();
  expect(selections).toHaveLength(1);
  expect(selections[0]!.selectionId).toBe("sel-away");
});

// 3 — toggle off by selectionId
it("removes a selection when the same selectionId is added a second time", () => {
  const sel = makeSelection({ selectionId: "sel-toggle" });
  const { addSelection } = useBetSlipStore.getState();
  addSelection(sel);
  addSelection(sel); // second click → deselect

  const { selections, isOpen } = useBetSlipStore.getState();
  expect(selections).toHaveLength(0);
  expect(isOpen).toBe(false);
});

// 4 — reject 21st selection
it("sets an error and refuses to add a 21st selection", () => {
  const { addSelection } = useBetSlipStore.getState();

  // Add 20 selections from 20 distinct events
  for (let i = 1; i <= 20; i++) {
    addSelection(
      makeSelection({ selectionId: `sel-${i}`, eventId: `evt-unique-${i}` })
    );
  }
  expect(useBetSlipStore.getState().selections).toHaveLength(20);

  // 21st attempt from a brand-new event — must be refused
  addSelection(
    makeSelection({ selectionId: "sel-21", eventId: "evt-unique-21" })
  );

  const { selections, error } = useBetSlipStore.getState();
  expect(selections).toHaveLength(20);
  expect(error).toMatch(/maximum 20/i);
});

// 5 — remove + close
it("sets isOpen to false when the last selection is removed", () => {
  const sel = makeSelection();
  const { addSelection, removeSelection } = useBetSlipStore.getState();
  addSelection(sel);
  expect(useBetSlipStore.getState().isOpen).toBe(true);

  removeSelection(sel.selectionId);

  const { selections, isOpen } = useBetSlipStore.getState();
  expect(selections).toHaveLength(0);
  expect(isOpen).toBe(false);
});

// 6 — accaOdds
it("computes accaOdds as the product of all selection odds", () => {
  const selections: Selection[] = [
    { ...makeSelection(), odds: 2.0, addedAt: Date.now() },
    { ...makeSelection(), odds: 1.5, addedAt: Date.now() },
    { ...makeSelection(), odds: 3.0, addedAt: Date.now() },
  ];
  expect(accaOdds(selections)).toBeCloseTo(9.0);
});

// 7 — potentialReturn
it("computes potentialReturn correctly for single and acca bet types", () => {
  const selections: Selection[] = [
    { ...makeSelection(), odds: 3.0, addedAt: Date.now() },
    { ...makeSelection(), odds: 2.0, addedAt: Date.now() },
  ];

  // single: stake × first selection odds
  expect(potentialReturn(selections, 100, "single")).toBeCloseTo(300);

  // acca: stake × product of all odds (100 × 3.0 × 2.0 = 600)
  expect(potentialReturn(selections, 100, "acca")).toBeCloseTo(600);

  // null stake → 0
  expect(potentialReturn(selections, null, "acca")).toBe(0);
});

// 8 — localStorage persist
it("persists selections and stake to localStorage under the correct key", () => {
  const { addSelection, updateStake } = useBetSlipStore.getState();
  addSelection(makeSelection({ selectionId: "sel-persist" }));
  updateStake("250");

  const raw = localStorage.getItem("sportsbook_platform_slip");
  expect(raw).not.toBeNull();

  const stored = JSON.parse(raw!);
  expect(stored.state.selections).toHaveLength(1);
  expect(stored.state.selections[0].selectionId).toBe("sel-persist");
  expect(stored.state.stakeInput).toBe("250");
});

// 9 — stale rehydrate (testing the pure logic exported for testability)
it("applyStaleCheck clears selections older than 6 h and flags them as stale", () => {
  const freshSel: Selection = {
    ...makeSelection(),
    addedAt: Date.now() - 1000,
  };
  const staleSel: Selection = {
    ...makeSelection(),
    addedAt: Date.now() - STALE_MS - 5000,
  };

  const freshResult = applyStaleCheck([freshSel], Date.now());
  expect(freshResult.isStale).toBe(false);
  expect(freshResult.cleared).toHaveLength(1);

  const staleResult = applyStaleCheck([staleSel], Date.now());
  expect(staleResult.isStale).toBe(true);
  expect(staleResult.cleared).toHaveLength(0);

  // Mixed: any stale selection causes the whole set to clear
  const mixedResult = applyStaleCheck([freshSel, staleSel], Date.now());
  expect(mixedResult.isStale).toBe(true);
  expect(mixedResult.cleared).toHaveLength(0);
});

// 10 — reset
it("reset clears all state back to initial values", () => {
  const { addSelection, updateStake, setBetType, setOpen, reset } =
    useBetSlipStore.getState();

  addSelection(makeSelection());
  updateStake("500");
  setBetType("acca");
  setOpen(true);

  reset();

  const state = useBetSlipStore.getState();
  expect(state.selections).toHaveLength(0);
  expect(state.stake).toBeNull();
  expect(state.stakeInput).toBe("");
  expect(state.betType).toBe("single");
  expect(state.isOpen).toBe(false);
  expect(state.error).toBeNull();
});

// 11 — SSR guard
it("handles SSR environment gracefully (typeof window === 'undefined')", async () => {
  const originalWindow = global.window;
  // @ts-ignore
  delete global.window;

  vi.resetModules();
  const { useBetSlipStore: ssrStore } = await import("./betSlip.store");
  expect(ssrStore).toBeDefined();

  // Restore
  global.window = originalWindow;
  vi.resetModules();
});

// 12 — stale rehydrate
it("clears selections and sets error on rehydration if stale", async () => {
  const staleData = {
    state: {
      selections: [
        {
          selectionId: "sel-stale",
          eventId: "evt-stale",
          odds: 2.0,
          homeTeam: "Home",
          awayTeam: "Away",
          league: "League",
          market: "home",
          marketName: "Match Winner",
          isLive: false,
          addedAt: Date.now() - STALE_MS - 5000,
        }
      ],
      stake: 100,
      stakeInput: "100",
      betType: "single",
    },
    version: 0,
  };
  localStorage.setItem("sportsbook_platform_slip", JSON.stringify(staleData));

  vi.resetModules();
  const { useBetSlipStore: newStore } = await import("./betSlip.store");

  // Await the setTimeout tick
  await new Promise((resolve) => setTimeout(resolve, 0));

  const state = newStore.getState();
  expect(state.selections).toHaveLength(0);
  expect(state.stake).toBeNull();
  expect(state.stakeInput).toBe("");
  expect(state.error).toBe("Your previous selections expired");

  vi.resetModules();
});

// 13 — odds warning actions
it("handles setOddsWarning, acceptOddsWarning, clearOddsWarnings", () => {
  const { addSelection, setOddsWarning, acceptOddsWarning, clearOddsWarnings } =
    useBetSlipStore.getState();

  const sel = makeSelection({ selectionId: "sel-warning", odds: 2.0 });
  addSelection(sel);

  // 1. set warning
  setOddsWarning("sel-warning", 2.5);
  let state = useBetSlipStore.getState();
  expect(state.oddsWarnings["sel-warning"]).toEqual({ currentOdds: 2.5, accepted: false });

  // 2. accept warning with invalid key (should do nothing)
  acceptOddsWarning("invalid-key");
  state = useBetSlipStore.getState();
  expect(state.oddsWarnings["sel-warning"]).toBeDefined();

  // 3. accept warning with valid key (should update odds and delete warning)
  acceptOddsWarning("sel-warning");
  state = useBetSlipStore.getState();
  expect(state.selections[0]!.odds).toBe(2.5);
  expect(state.oddsWarnings["sel-warning"]).toBeUndefined();

  // 4. clear warnings
  setOddsWarning("sel-warning", 3.0);
  clearOddsWarnings();
  expect(useBetSlipStore.getState().oddsWarnings).toEqual({});
});

// 14 — transient state actions
it("handles transient actions: setSubmitting, setSuspended, setInsufficientFunds", () => {
  const { setSubmitting, setSuspended, setInsufficientFunds } =
    useBetSlipStore.getState();

  setSubmitting(true);
  expect(useBetSlipStore.getState().isSubmitting).toBe(true);

  setSuspended("sel-1", true);
  expect(useBetSlipStore.getState().suspendedSelections["sel-1"]).toBe(true);

  setInsufficientFunds("low balance");
  expect(useBetSlipStore.getState().insufficientFundsError).toBe("low balance");
});

// 15 — acceptOddsWarning with multiple selections (covers fallback branch s)
it("acceptOddsWarning updates correct selection and leaves others unchanged", () => {
  const { addSelection, setOddsWarning, acceptOddsWarning } =
    useBetSlipStore.getState();

  addSelection(makeSelection({ selectionId: "sel-1", odds: 2.0 }));
  addSelection(makeSelection({ selectionId: "sel-2", odds: 3.0 }));

  setOddsWarning("sel-1", 2.5);
  acceptOddsWarning("sel-1");

  const state = useBetSlipStore.getState();
  expect(state.selections.find(s => s.selectionId === "sel-1")!.odds).toBe(2.5);
  expect(state.selections.find(s => s.selectionId === "sel-2")!.odds).toBe(3.0);
});

// 16 — edge cases for potentialReturn and updateStake
it("handles potentialReturn with undefined odds and updateStake with empty/invalid input", () => {
  const { updateStake } = useBetSlipStore.getState();

  // potentialReturn with undefined odds
  // @ts-ignore
  const selectionsNoOdds = [{ ...makeSelection(), odds: undefined, addedAt: Date.now() }];
  // @ts-ignore
  expect(potentialReturn(selectionsNoOdds, 100, "single")).toBe(100);

  // updateStake empty
  updateStake("");
  expect(useBetSlipStore.getState().stake).toBeNull();

  // updateStake invalid
  updateStake("abc");
  expect(useBetSlipStore.getState().stake).toBeNull();
});

// 17 — handles empty rehydration state (covers !state check)
it("handles empty rehydration state", async () => {
  localStorage.setItem("sportsbook_platform_slip", "null");
  vi.resetModules();
  const { useBetSlipStore: newStore } = await import("./betSlip.store");
  expect(newStore).toBeDefined();

  localStorage.setItem("sportsbook_platform_slip", "{}");
  vi.resetModules();
  const { useBetSlipStore: newStore2 } = await import("./betSlip.store");
  expect(newStore2).toBeDefined();

  vi.resetModules();
});

// 18 — manually trigger onRehydrateStorage callback with null to cover early return
it("manually triggers onRehydrateStorage callback with null", () => {
  const options = (useBetSlipStore as any).persist?.getOptions();
  expect(options).toBeDefined();
  expect(options.onRehydrateStorage).toBeDefined();

  const listener = options.onRehydrateStorage();
  expect(listener).toBeDefined();

  // Call it with null/undefined to trigger early return
  listener(null);
  listener(undefined);
});
