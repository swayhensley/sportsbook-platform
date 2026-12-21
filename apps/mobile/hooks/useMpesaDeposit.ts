/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — M-Pesa deposit lifecycle

   The client-side orchestration of a SERVER-OWNED flow (ADR-0008 §3). It submits
   an intent and renders server truth — zero money math here. State machine:

     idle → (submit) → pending → { completed | failed | timeout }

   plus two designed off-ramps set on the initiate call:
     • paused   — DEPOSITS_PAUSED kill switch (503): banner + disabled submit
     • upgrade  — APP_UPGRADE_REQUIRED floor (426): forced-upgrade screen

   Polling: useDepositStatus runs ONLY while phase==='pending' (enabled gate),
   at POLL_INTERVAL_MS, with a hard stop at the timeout horizon (useDeadline).
   A terminal status flips `enabled` false → the interval is cleared (no zombies).
   focusManager (wired in app/_layout) pauses the interval in background and
   resumes+refetches on foreground.

   `timeout` is RECONCILABLE, not terminal (M-Pesa often confirms just after the
   90s horizon): a single status refetch — on app foreground OR the manual "check
   status" button — promotes timeout→completed/failed against server truth. It is
   ONE fetch per trigger, never a resumed 2.5s poll (the horizon already passed).
   ───────────────────────────────────────────── */

import { useCallback, useEffect, useRef, useState } from "react";
import { focusManager, useQueryClient } from "@tanstack/react-query";
import {
  useInitiateDeposit,
  useDepositStatus,
  queryKeys,
  isKillSwitchError,
  isAppUpgradeRequiredError,
  appUpgradeDetails,
} from "@repo/api-client";
import { InitiateDepositSchema, type AppUpgradeRequiredDetailsParsed } from "@repo/shared";
import { apiClient } from "../lib/api-client";
import { depositCopy, DEFAULT_LOCALE, type Locale } from "../lib/deposit-copy";
import { useDeadline } from "./useDeadline";

/** Poll every 2.5s (within the 2–3s brief) and give up after 90s (mirrors web). */
export const POLL_INTERVAL_MS = 2500;
export const POLL_WINDOW_SECS = 90;

export type DepositPhase = "idle" | "pending" | "completed" | "failed" | "timeout";

export interface MpesaDepositState {
  phase: DepositPhase;
  submitting: boolean;
  secondsLeft: number;
  creditedAmount: number;
  paused: boolean;
  /** Non-null ⇒ render the forced-upgrade screen. Fields may be blank if the
      server omitted details (still upgrade, just no deep link). */
  upgrade: AppUpgradeRequiredDetailsParsed | null;
  errorMsg: string | null;
  /** A reconciliation refetch is in flight (foreground or manual "check status"). */
  checking: boolean;
  submit: (amount: string, phone: string) => void;
  /** Manual mirror of the foreground reconcile — single status refetch in timeout. */
  checkStatus: () => void;
  reset: () => void;
}

export function useMpesaDeposit(locale: Locale = DEFAULT_LOCALE): MpesaDepositState {
  const copy = depositCopy(locale);
  const queryClient = useQueryClient();

  const [phase, setPhase] = useState<DepositPhase>("idle");
  const [checkoutId, setCheckoutId] = useState<string | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [creditedAmount, setCreditedAmount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [upgrade, setUpgrade] = useState<AppUpgradeRequiredDetailsParsed | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initiate = useInitiateDeposit(apiClient);
  const status = useDepositStatus(apiClient, checkoutId, {
    enabled: phase === "pending",
    refetchInterval: POLL_INTERVAL_MS,
  });

  // React to server-canonical status from BOTH the pending poll and a timeout
  // reconciliation. FAILED covers cancelled/failed (the API does not model them
  // separately); COMPLETED refetches the ledger-truth balance. PENDING is a no-op
  // — pending keeps polling, timeout stays timeout (the horizon already passed).
  useEffect(() => {
    if ((phase !== "pending" && phase !== "timeout") || !status.data) return;
    if (status.data.status === "COMPLETED") {
      setCreditedAmount(status.data.amount);
      setPhase("completed");
      void queryClient.invalidateQueries({ queryKey: queryKeys.walletBalance() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.walletTransactions() });
    } else if (status.data.status === "FAILED") {
      setPhase("failed");
    }
  }, [phase, status.data, queryClient]);

  // Client-only timeout horizon — self-correcting across background/foreground.
  const secondsLeft = useDeadline(
    deadline,
    phase === "pending",
    useCallback(() => setPhase("timeout"), [])
  );

  // ── Timeout reconciliation — ONE status refetch per trigger, not a poll ──────
  // The status query is disabled in timeout (enabled: phase==="pending"), so a
  // manual refetch fetches exactly once without re-arming the 2.5s interval. Refs
  // keep the trigger stable (subscribe once) while reading the latest phase/refetch.
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const refetchRef = useRef(status.refetch);
  refetchRef.current = status.refetch;

  const checkStatus = useCallback((): void => {
    if (phaseRef.current !== "timeout") return;
    void refetchRef.current();
  }, []);

  // On app foreground while timed out, reconcile once. focusManager (bridged to RN
  // AppState in app/_layout) notifies only on focus-state CHANGE → exactly one
  // reconciliation per foreground, not a resumed poller.
  useEffect(() => {
    return focusManager.subscribe(() => {
      if (focusManager.isFocused()) checkStatus();
    });
  }, [checkStatus]);

  const submit = useCallback(
    (amountInput: string, phoneInput: string): void => {
      setErrorMsg(null);
      // Validate against the SHARED schema — same money rule the server enforces.
      const parsed = InitiateDepositSchema.safeParse({
        amount: Number(amountInput),
        phone: phoneInput,
      });
      if (!parsed.success) {
        const onPhone = parsed.error.issues.some((i) => i.path[0] === "phone");
        setErrorMsg(onPhone ? copy.phoneError : copy.amountError);
        return;
      }
      initiate.mutate(
        { amount: parsed.data.amount, phone: phoneInput },
        {
          onSuccess: (res) => {
            setCheckoutId(res.checkoutRequestId);
            setDeadline(Date.now() + POLL_WINDOW_SECS * 1000);
            setPhase("pending");
          },
          onError: (err) => {
            if (isAppUpgradeRequiredError(err)) {
              setUpgrade(appUpgradeDetails(err) ?? { minVersion: "", downloadUrl: "" });
            } else if (isKillSwitchError(err)) {
              setPaused(true);
            } else {
              setErrorMsg(copy.genericError);
            }
          },
        }
      );
    },
    [initiate, copy.phoneError, copy.amountError, copy.genericError]
  );

  const reset = useCallback((): void => {
    setPhase("idle");
    setCheckoutId(null);
    setDeadline(null);
    setCreditedAmount(0);
    setErrorMsg(null);
  }, []);

  return {
    phase,
    submitting: initiate.isPending,
    secondsLeft,
    creditedAmount,
    paused,
    upgrade,
    errorMsg,
    checking: status.isFetching,
    submit,
    checkStatus,
    reset,
  };
}
