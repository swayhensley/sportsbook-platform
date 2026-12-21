/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — bet-slip store (Context + reducer)

   Mirrors apps/web/store/betSlip.store.ts semantics VERBATIM (no zustand on
   mobile — same behaviour via Context + useReducer, no new dep):
     • addSelection toggles off an identical outcome; otherwise replaces any
       existing selection for the SAME event, then caps at 20.
     • single vs multi; stake parsed like web; MIN_STAKE 20.
     • potential-return + acca odds come from the SHARED display calc
       (@repo/shared) — the app implements NO betting math of its own; the
       server's placement response stays canonical.
   No money logic here — this is a UI intake buffer (ADR-0008 §3).
   ───────────────────────────────────────────── */

import { createContext, useContext, useMemo, useReducer, type ReactNode } from "react";
import { accaOdds, potentialReturn, type Selection, type SlipReturnMode } from "@repo/shared";

export const MAX_SELECTIONS = 20;
export const MIN_STAKE = 20; // KES — mirrors web betSlip.store MIN_STAKE

export type SlipSelection = Selection;
export type SlipMode = SlipReturnMode; // "single" | "multi"

interface SlipState {
  selections: SlipSelection[];
  stakeInput: string;
  mode: SlipMode;
  error: string | null;
  isOpen: boolean;
  /**
   * A GUEST tried to place this slip and was sent to the auth stack. The slip is
   * held — selections and stake untouched — so that signing in RESUMES the
   * placement instead of discarding the user's work.
   */
  pendingAuth: boolean;
}

const INITIAL: SlipState = {
  selections: [],
  stakeInput: "",
  mode: "single",
  error: null,
  isOpen: false,
  pendingAuth: false,
};

type Action =
  | { type: "ADD"; selection: Omit<SlipSelection, "addedAt"> }
  | { type: "REMOVE"; selectionId: string }
  | { type: "STAKE"; input: string }
  | { type: "MODE"; mode: SlipMode }
  | { type: "OPEN"; open: boolean }
  | { type: "REQUIRE_AUTH" }
  | { type: "RESUME_AFTER_AUTH" }
  | { type: "RESET" };

function reducer(state: SlipState, action: Action): SlipState {
  switch (action.type) {
    case "ADD": {
      const incoming = action.selection;
      // Toggle off the exact same outcome.
      if (state.selections.some((s) => s.selectionId === incoming.selectionId)) {
        return {
          ...state,
          selections: state.selections.filter((s) => s.selectionId !== incoming.selectionId),
          error: null,
        };
      }
      // One selection per event: drop any existing pick for this event, then cap.
      const filtered = state.selections.filter((s) => s.eventId !== incoming.eventId);
      if (filtered.length >= MAX_SELECTIONS) {
        return { ...state, error: `Maximum ${MAX_SELECTIONS} selections per slip` };
      }
      return {
        ...state,
        selections: [...filtered, { ...incoming, addedAt: Date.now() }],
        error: null,
      };
    }
    case "REMOVE": {
      const selections = state.selections.filter((s) => s.selectionId !== action.selectionId);
      // Close the sheet if the slip just emptied.
      return { ...state, selections, isOpen: selections.length > 0 && state.isOpen, error: null };
    }
    case "STAKE":
      return { ...state, stakeInput: action.input, error: null };
    case "MODE":
      return { ...state, mode: action.mode };
    case "OPEN":
      return { ...state, isOpen: action.open };
    case "REQUIRE_AUTH":
      // Dismiss the sheet on the way to the auth stack — it is a Modal, and the
      // tabs remain mounted beneath the auth screens, so leaving it open would
      // float it over the login form. Selections + stake are deliberately kept.
      return { ...state, isOpen: false, pendingAuth: true, error: null };
    case "RESUME_AFTER_AUTH":
      // Back from a successful sign-in: re-open the held slip, intact.
      return { ...state, isOpen: true, pendingAuth: false };
    case "RESET":
      return INITIAL;
    default:
      return state;
  }
}

export interface BetSlipValue {
  selections: SlipSelection[];
  count: number;
  stakeInput: string;
  stake: number | null;
  mode: SlipMode;
  error: string | null;
  totalOdds: number;
  potentialReturn: number;
  isValid: boolean;
  isOpen: boolean;
  pendingAuth: boolean;
  addSelection: (selection: Omit<SlipSelection, "addedAt">) => void;
  removeSelection: (selectionId: string) => void;
  has: (selectionId: string) => boolean;
  setStake: (input: string) => void;
  setMode: (mode: SlipMode) => void;
  open: () => void;
  close: () => void;
  /** Guest hit "Place bet": hold the slip and close the sheet for the auth stack. */
  requireAuth: () => void;
  /** Signed in: re-open the held slip with its selections intact. */
  resumeAfterAuth: () => void;
  reset: () => void;
}

const BetSlipContext = createContext<BetSlipValue | null>(null);

export function useBetSlip(): BetSlipValue {
  const ctx = useContext(BetSlipContext);
  if (!ctx) throw new Error("useBetSlip must be used within <BetSlipProvider>");
  return ctx;
}

export function BetSlipProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, INITIAL);

  const value = useMemo<BetSlipValue>(() => {
    const numeric = parseFloat(state.stakeInput);
    const stake = state.stakeInput === "" || isNaN(numeric) ? null : numeric;
    // Effective mode: a single selection is always "single" regardless of tab.
    const effectiveMode: SlipMode = state.selections.length > 1 ? state.mode : "single";
    return {
      selections: state.selections,
      count: state.selections.length,
      stakeInput: state.stakeInput,
      stake,
      mode: state.mode,
      error: state.error,
      totalOdds: accaOdds(state.selections),
      potentialReturn: potentialReturn(state.selections, stake, effectiveMode),
      isValid: state.selections.length > 0 && stake !== null && stake >= MIN_STAKE,
      isOpen: state.isOpen,
      pendingAuth: state.pendingAuth,
      addSelection: (selection) => dispatch({ type: "ADD", selection }),
      removeSelection: (selectionId) => dispatch({ type: "REMOVE", selectionId }),
      has: (selectionId) => state.selections.some((s) => s.selectionId === selectionId),
      setStake: (input) => dispatch({ type: "STAKE", input }),
      setMode: (mode) => dispatch({ type: "MODE", mode }),
      open: () => dispatch({ type: "OPEN", open: true }),
      close: () => dispatch({ type: "OPEN", open: false }),
      requireAuth: () => dispatch({ type: "REQUIRE_AUTH" }),
      resumeAfterAuth: () => dispatch({ type: "RESUME_AFTER_AUTH" }),
      reset: () => dispatch({ type: "RESET" }),
    };
  }, [state]);

  return <BetSlipContext.Provider value={value}>{children}</BetSlipContext.Provider>;
}
