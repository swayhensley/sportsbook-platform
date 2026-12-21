"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Selection, SlipBetType } from "@repo/shared";

// ── Constants ─────────────────────────────────────────────────────────────────

export const STALE_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_SELECTIONS = 20;
const MIN_STAKE = 20;
const STORAGE_KEY = "sportsbook_platform_slip";

// ── Computed selectors (pure functions — never stored state) ──────────────────

export function accaOdds(selections: Selection[]): number {
  return selections.reduce((acc, s) => acc * s.odds, 1);
}

export function potentialReturn(
  selections: Selection[],
  stake: number | null,
  betType: SlipBetType
): number {
  if (stake === null || selections.length === 0) return 0;
  if (betType === "single") return round2(stake * (selections[0]?.odds ?? 1));
  return round2(stake * accaOdds(selections));
}

export function isValid(
  selections: Selection[],
  stake: number | null
): boolean {
  return selections.length > 0 && stake !== null && stake >= MIN_STAKE;
}

/** Exported so tests can verify stale-check logic without touching Zustand internals. */
export function applyStaleCheck(
  selections: Selection[],
  now: number
): { isStale: boolean; cleared: Selection[] } {
  const isStale = selections.some((s) => now - s.addedAt > STALE_MS);
  return { isStale, cleared: isStale ? [] : selections };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── State ─────────────────────────────────────────────────────────────────────

interface BetSlipState {
  selections: Selection[];
  stake: number | null;
  stakeInput: string;
  betType: SlipBetType;
  isOpen: boolean;
  error: string | null;

  // Transient/UI-only states (not persisted)
  isSubmitting: boolean;
  oddsWarnings: Record<string, { currentOdds: number; accepted: boolean }>;
  suspendedSelections: Record<string, boolean>;
  insufficientFundsError: string | null;
  // Copy for a bonus-specific placement rejection (BONUS_STAKE_EXCEEDS /
  // BONUS_MIN_ODDS), mapped from the authoritative error.details.
  bonusRejection: string | null;
}

// ── Actions ───────────────────────────────────────────────────────────────────

interface BetSlipActions {
  addSelection: (selection: Omit<Selection, "addedAt">) => void;
  removeSelection: (selectionId: string) => void;
  updateStake: (input: string) => void;
  setBetType: (betType: SlipBetType) => void;
  setOpen: (open: boolean) => void;
  reset: () => void;

  // UI status updates
  setSubmitting: (submitting: boolean) => void;
  setOddsWarning: (selectionId: string, currentOdds: number) => void;
  acceptOddsWarning: (selectionId: string) => void;
  clearOddsWarnings: () => void;
  setSuspended: (selectionId: string, suspended: boolean) => void;
  setInsufficientFunds: (error: string | null) => void;
  setBonusRejection: (error: string | null) => void;
}

type BetSlipStore = BetSlipState & BetSlipActions;

const INITIAL_STATE: BetSlipState = {
  selections: [],
  stake: null,
  stakeInput: "",
  betType: "single",
  isOpen: false,
  error: null,
  isSubmitting: false,
  oddsWarnings: {},
  suspendedSelections: {},
  insufficientFundsError: null,
  bonusRejection: null,
};

// ── Store ─────────────────────────────────────────────────────────────────────

export const useBetSlipStore = create<BetSlipStore>()(
  persist(
    (set, get) => ({
      ...INITIAL_STATE,

      addSelection: (incoming) => {
        const { selections } = get();

        // Toggle off if the exact same outcome is already selected
        if (selections.some((s) => s.selectionId === incoming.selectionId)) {
          const next = selections.filter(
            (s) => s.selectionId !== incoming.selectionId
          );
          set({ selections: next, isOpen: next.length > 0, error: null });
          return;
        }

        // Remove any existing selection for the same event, then enforce cap
        const filtered = selections.filter(
          (s) => s.eventId !== incoming.eventId
        );
        if (filtered.length >= MAX_SELECTIONS) {
          set({ error: `Maximum ${MAX_SELECTIONS} selections per slip` });
          return;
        }

        set({
          selections: [...filtered, { ...incoming, addedAt: Date.now() }],
          isOpen: true,
          error: null,
        });
      },

      removeSelection: (selectionId) => {
        const next = get().selections.filter(
          (s) => s.selectionId !== selectionId
        );
        set({ selections: next, isOpen: next.length > 0, error: null });
      },

      updateStake: (input) => {
        const numeric = parseFloat(input);
        set({
          stakeInput: input,
          stake: input === "" || isNaN(numeric) ? null : numeric,
          error: null,
          insufficientFundsError: null, // clear balance warning on stake edit
          bonusRejection: null, // clear bonus rejection on stake edit
        });
      },

      setBetType: (betType) => set({ betType }),

      setOpen: (isOpen) => set({ isOpen }),

      setSubmitting: (isSubmitting) => set({ isSubmitting }),

      setOddsWarning: (selectionId, currentOdds) => set((state) => ({
        oddsWarnings: {
          ...state.oddsWarnings,
          [selectionId]: { currentOdds, accepted: false },
        },
      })),

      acceptOddsWarning: (selectionId) => {
        const { selections, oddsWarnings } = get();
        const warning = oddsWarnings[selectionId];
        if (!warning) return;

        const updated = selections.map((s) =>
          s.selectionId === selectionId ? { ...s, odds: warning.currentOdds } : s
        );

        const nextWarnings = { ...oddsWarnings };
        delete nextWarnings[selectionId];

        set({
          selections: updated,
          oddsWarnings: nextWarnings,
        });
      },

      clearOddsWarnings: () => set({ oddsWarnings: {} }),

      setSuspended: (selectionId, suspended) => set((state) => ({
        suspendedSelections: {
          ...state.suspendedSelections,
          [selectionId]: suspended,
        },
      })),

      setInsufficientFunds: (insufficientFundsError) => set({ insufficientFundsError }),

      setBonusRejection: (bonusRejection) => set({ bonusRejection }),

      reset: () => set({
        ...INITIAL_STATE,
        isSubmitting: false,
        oddsWarnings: {},
        suspendedSelections: {},
        insufficientFundsError: null,
        bonusRejection: null,
      }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => {
        if (typeof window === "undefined") {
          // SSR guard: no-op storage so the server never touches localStorage
          return {
            getItem: () => null,
            setItem: () => {},
            removeItem: () => {},
          };
        }
        return localStorage;
      }),
      // Only persist user-driven state — computed and transient fields are omitted
      partialize: (state) => ({
        selections: state.selections,
        stake: state.stake,
        stakeInput: state.stakeInput,
        betType: state.betType,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const { isStale } = applyStaleCheck(state.selections, Date.now());
        if (isStale) {
          // Defer to next tick to ensure useBetSlipStore is initialized
          setTimeout(() => {
            useBetSlipStore.setState({
              selections: [],
              stake: null,
              stakeInput: "",
              error: "Your previous selections expired",
            });
          }, 0);
        }
      },
    }
  )
);
