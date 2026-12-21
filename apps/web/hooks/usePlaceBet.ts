"use client";

import React, { useRef, useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useBetSlipStore } from "@/store/betSlip.store";
import { placeBet, ApiError } from "@/lib/api/bets.api";
import { api } from "@/lib/api";
import type { PlaceBetRequest, ApiResponse } from "@repo/shared";
import { showToast } from "@/lib/toast";
import { mapPlacementRejection } from "@/lib/bonusRejection";
import { useAuthStore } from "@/store/auth.store";

// Stable UUID generator fallback
const generateUUID = () => 
  typeof crypto !== "undefined" && crypto.randomUUID 
    ? crypto.randomUUID() 
    : "idem-" + Math.random().toString(36).substring(2, 15) + "-" + Date.now();

export function usePlaceBet({ onSuccess }: { onSuccess?: (data: any) => void } = {}) {
  const router = useRouter();
  const store = useBetSlipStore();

  const [idempotencyKey, setIdempotencyKey] = useState(generateUUID);

  const regenerateKey = () => {
    setIdempotencyKey(generateUUID());
  };

  // Regenerate key when selections become empty (e.g. store.reset() or manual empty)
  const count = store.selections.length;
  const [prevCount, setPrevCount] = useState(count);

  if (count !== prevCount) {
    setPrevCount(count);
    if (count === 0 && prevCount > 0) {
      setIdempotencyKey(generateUUID());
    }
  }

  const mutation = useMutation({
    onMutate: () => {
      store.setSubmitting(true);
    },
    mutationFn: async () => {
      const { selections, stake, betType, oddsWarnings } = useBetSlipStore.getState();

      if (selections.length === 0) {
        throw new Error("NO_SELECTIONS");
      }

      // Pre-submit check: run odds freshness check
      const hasUnaccepted = Object.values(oddsWarnings).some((w) => !w.accepted);
      if (hasUnaccepted) {
        throw new Error("UNACCEPTED_ODDS");
      }

      let hasDrift = false;
      const newWarnings: Record<string, { currentOdds: number; accepted: boolean }> = {};

      for (const sel of selections) {
        try {
          const response = await api.get<ApiResponse<any>>(`/odds/selection/${sel.selectionId}`);
          const data = response.data;
          let currentOdds: number | undefined;

          if (data && data.compiledOdds) {
            currentOdds = parseFloat(data.compiledOdds);
          }

          if (currentOdds !== undefined && Math.abs(currentOdds - sel.odds) > 0.01) {
            hasDrift = true;
            newWarnings[sel.selectionId] = { currentOdds, accepted: false };
          }
        } catch (e) {
          // Ignore connection errors during freshness checks
        }
      }

      if (hasDrift) {
        useBetSlipStore.setState({ oddsWarnings: newWarnings });
        throw new Error("ODDS_DRIFT_DETECTED");
      }

      // Perform mutation
      const mappedType = betType === "single" ? "SINGLE" : betType === "acca" ? "MULTI" : "SYSTEM";
      const payload: PlaceBetRequest = {
        type: mappedType,
        stakeAmount: (stake || 0).toFixed(2),
        selections: selections.map((s) => ({
          selectionId: s.selectionId,
          acceptedOdds: s.odds.toFixed(2),
        })),
        idempotencyKey,
      };

      return placeBet(payload);
    },
    onSuccess: (data) => {
      store.reset();
      regenerateKey();
      const betId = data.betSlipId;
      if (onSuccess) {
        onSuccess(data);
      } else {
        router.push(`/bets/confirmation?id=${betId}`);
      }
    },
    onError: (error: any) => {
      if (error.message === "ODDS_DRIFT_DETECTED" || error.message === "UNACCEPTED_ODDS") {
        store.setSubmitting(false);
        return;
      }
      
      if (error instanceof ApiError) {
        if (error.code === "ODDS_CHANGED") {
          const newWarnings: Record<string, { currentOdds: number; accepted: boolean }> = {};
          const changed = error.details?.selections || [];
          changed.forEach((item: any) => {
            newWarnings[item.selectionId] = { currentOdds: item.currentOdds, accepted: false };
          });
          useBetSlipStore.setState({
            oddsWarnings: newWarnings,
            isSubmitting: false,
          });
        } 
        else if (error.code === "MARKET_SUSPENDED") {
          const suspendedId = error.details?.selectionId;
          if (suspendedId) {
            store.setSuspended(suspendedId, true);
            setTimeout(() => {
              store.removeSelection(suspendedId);
              useBetSlipStore.setState((state) => {
                const nextSuspended = { ...state.suspendedSelections };
                delete nextSuspended[suspendedId];
                return { suspendedSelections: nextSuspended };
              });
            }, 2000);
          }
          store.setSubmitting(false);
        } 
        else if (error.code === "BONUS_STAKE_EXCEEDS" || error.code === "BONUS_MIN_ODDS") {
          // Authoritative at-rejection values from error.details; client-state
          // bonus balance is the fallback only if details are somehow absent.
          const fallbackBonus = useAuthStore.getState().balance?.bonusAmount;
          store.setBonusRejection(
            mapPlacementRejection(error.code, error.details, { bonusBalance: fallbackBonus })
          );
          store.setSubmitting(false);
        }
        else if (error.code === "INSUFFICIENT_FUNDS") {
          store.setInsufficientFunds(mapPlacementRejection("INSUFFICIENT_FUNDS", error.details));
          store.setSubmitting(false);
        }
        else if (error.code === "DUPLICATE_BET") {
          store.reset();
          regenerateKey();
          const betId = error.details?.betId || error.details?.betSlipId;
          router.push(`/bets/confirmation?id=${betId}`);
        } 
        else if (error.code === "RATE_LIMITED") {
          const retryAfter = error.details?.retryAfter ?? 10;
          showToast(`Slow down — try again in ${retryAfter}s`, "error");
          store.setSubmitting(false);
        } 
        else {
          showToast("Something went wrong. Your bet was NOT placed.", "error");
          store.setSubmitting(false);
        }
      } else {
        showToast("Something went wrong. Your bet was NOT placed.", "error");
        store.setSubmitting(false);
      }
    },
  });

  return {
    ...mutation,
    idempotencyKey,
    regenerateKey,
  };
}
