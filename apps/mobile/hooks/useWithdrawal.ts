/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — M-Pesa B2C withdrawal lifecycle

   The client-side orchestration of a SERVER-OWNED payout (ADR-0008 §3). It submits
   an intent and renders server truth — zero money math, zero eligibility calls.

     idle → (submit) → [otp] → pending → { completed | failed | timeout }

   plus three designed off-ramps, each set from a TYPED server rejection:
     • paused   — WITHDRAWALS_PAUSED kill switch (503): banner + disabled submit
     • upgrade  — APP_UPGRADE_REQUIRED floor (426): forced-upgrade screen
     • kyc      — KYC_REQUIRED (403): the verification gate (also pre-empted from
                  the profile so the user never fills a form that cannot succeed)

   The `otp` phase is the SERVER's step-up challenge (401 OTP_REQUIRED). The app
   never decides that a code is needed — the threshold is server config and is not
   published — so the flow is always submit → maybe challenged → re-submit. The
   server has already SENT the code by the time we see the 401; "resend" is just
   the same code-less submit again.

   Differences from the deposit (A4): B2C is a server push to the user's M-Pesa —
   there is NO PIN prompt, so the wait is pure settlement latency, and the wallet
   is debited at REQUEST time (not on confirmation). Hence balance/transactions are
   invalidated on the 202 as well as on the terminal state — on FAILED the server
   reverses the hold, which is another balance change the client must not compute.

   Polling: useWithdrawalStatus runs ONLY while phase==='pending', at
   POLL_INTERVAL_MS, with a hard stop at the horizon (useDeadline). A terminal
   status flips `enabled` false → interval cleared (no zombies). `timeout` is
   RECONCILABLE, not terminal: ONE status refetch per app-foreground or per manual
   "check status" tap — never a resumed poll (the horizon already passed).
   ───────────────────────────────────────────── */

import { useCallback, useEffect, useRef, useState } from "react";
import { focusManager, useQueryClient } from "@tanstack/react-query";
import {
  useRequestWithdrawal,
  useWithdrawalStatus,
  queryKeys,
  ApiClientError,
  isKillSwitchError,
  isAppUpgradeRequiredError,
  isKycRequiredError,
  isOtpRequiredError,
  otpExpiresIn,
  appUpgradeDetails,
} from "@repo/api-client";
import { RequestWithdrawalSchema, type AppUpgradeRequiredDetailsParsed } from "@repo/shared";
import { apiClient } from "../lib/api-client";
import { withdrawalCopy, DEFAULT_LOCALE, type Locale } from "../lib/withdrawal-copy";
import { useDeadline } from "./useDeadline";

/**
 * Poll every 3s over a 120s horizon. Slower + longer than the deposit's 2.5s/90s
 * on purpose: there is no PIN prompt to answer (so no human latency to race), the
 * status route reads the DB row written by Daraja's B2C *result callback*, and
 * that callback is queued by Safaricom rather than returned inline.
 */
export const POLL_INTERVAL_MS = 3000;
export const POLL_WINDOW_SECS = 120;

export type WithdrawalPhase = "idle" | "otp" | "pending" | "completed" | "failed" | "timeout";

export interface WithdrawalState {
  phase: WithdrawalPhase;
  submitting: boolean;
  secondsLeft: number;
  paidAmount: number;
  paused: boolean;
  /** Non-null ⇒ the server refused on the KYC gate (403). */
  kycBlocked: boolean;
  upgrade: AppUpgradeRequiredDetailsParsed | null;
  errorMsg: string | null;
  /** Seconds the server said the just-sent step-up code is good for. */
  otpExpiry: number | null;
  /** A reconciliation refetch is in flight (foreground or manual "check status"). */
  checking: boolean;
  submit: (amount: string) => void;
  /** Re-submit the SAME amount with the server's step-up code. */
  submitOtp: (code: string) => void;
  /** Ask for a fresh code — a code-less re-submit; the server re-challenges. */
  resendOtp: () => void;
  checkStatus: () => void;
  reset: () => void;
}

/**
 * @param phone the account's REGISTERED M-Pesa number (payout destination).
 */
export function useWithdrawal(phone: string, locale: Locale = DEFAULT_LOCALE): WithdrawalState {
  const copy = withdrawalCopy(locale);
  const queryClient = useQueryClient();

  const [phase, setPhase] = useState<WithdrawalPhase>("idle");
  const [withdrawalId, setWithdrawalId] = useState<string | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [kycBlocked, setKycBlocked] = useState(false);
  const [upgrade, setUpgrade] = useState<AppUpgradeRequiredDetailsParsed | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [otpExpiry, setOtpExpiry] = useState<number | null>(null);

  // The amount the server is being asked for, held across the step-up round-trip
  // so the OTP re-submit re-sends the SAME intent (never a re-typed one).
  const [pendingAmount, setPendingAmount] = useState<number | null>(null);

  const request = useRequestWithdrawal(apiClient);
  const status = useWithdrawalStatus(apiClient, withdrawalId, {
    enabled: phase === "pending",
    refetchInterval: POLL_INTERVAL_MS,
  });

  const refreshMoney = useCallback((): void => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.walletBalance() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.walletTransactions() });
  }, [queryClient]);

  // React to server-canonical status from BOTH the pending poll and a timeout
  // reconciliation. PENDING is a no-op — pending keeps polling, timeout stays
  // timeout (the horizon already passed). Both terminal states move money (FAILED
  // reverses the request-time debit), so both refresh the ledger-truth balance.
  useEffect(() => {
    if ((phase !== "pending" && phase !== "timeout") || !status.data) return;
    if (status.data.status === "COMPLETED") {
      setPaidAmount(status.data.amount);
      setPhase("completed");
      refreshMoney();
    } else if (status.data.status === "FAILED") {
      setPhase("failed");
      refreshMoney();
    }
  }, [phase, status.data, refreshMoney]);

  // Client-only timeout horizon — self-correcting across background/foreground.
  const secondsLeft = useDeadline(
    deadline,
    phase === "pending",
    useCallback(() => setPhase("timeout"), [])
  );

  // ── Timeout reconciliation — ONE status refetch per trigger, not a poll ──────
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

  // Every rejection the server can hand back, mapped to a DESIGNED state. Money
  // rules (daily cap, insufficient funds) are the server's to phrase: its message
  // carries numbers we must not recompute, so it is shown verbatim. Only 5xx and
  // unrecognised envelopes fall back to generic copy.
  const handleError = useCallback(
    (err: unknown): void => {
      if (isAppUpgradeRequiredError(err)) {
        setUpgrade(appUpgradeDetails(err) ?? { minVersion: "", downloadUrl: "" });
      } else if (isKillSwitchError(err)) {
        setPaused(true);
      } else if (isKycRequiredError(err)) {
        // The gate itself is rendered from the PROFILE's verificationStatus (one
        // source of truth). A 403 here means our copy of it is stale — flag it so
        // the screen refetches, and keep the server's reason visible meanwhile.
        setKycBlocked(true);
        setErrorMsg(err instanceof ApiClientError ? err.message : copy.genericError);
      } else if (isOtpRequiredError(err)) {
        // The server already sent the code. Collect it and re-submit.
        setOtpExpiry(otpExpiresIn(err));
        setErrorMsg(phaseRef.current === "otp" ? copy.otpError : null);
        setPhase("otp");
      } else if (err instanceof ApiClientError && err.status < 500 && err.code !== "UNKNOWN_ERROR") {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(copy.genericError);
      }
    },
    [copy.genericError, copy.otpError]
  );

  const fire = useCallback(
    (amount: number, otpCode?: string): void => {
      request.mutate(
        { amount, phone, ...(otpCode ? { otpCode } : {}) },
        {
          onSuccess: (res) => {
            // The wallet was debited synchronously — the balance is already stale.
            setWithdrawalId(res.withdrawalId);
            setDeadline(Date.now() + POLL_WINDOW_SECS * 1000);
            setOtpExpiry(null);
            setErrorMsg(null);
            setPhase("pending");
            refreshMoney();
          },
          onError: handleError,
        }
      );
    },
    [request, phone, handleError, refreshMoney]
  );

  const submit = useCallback(
    (amountInput: string): void => {
      setErrorMsg(null);
      // Validate against the SHARED schema — the same KES 100–150,000 rule and
      // phone normalisation the server enforces. No invented client money rules.
      const parsed = RequestWithdrawalSchema.safeParse({ amount: Number(amountInput), phone });
      if (!parsed.success) {
        setErrorMsg(copy.amountError);
        return;
      }
      setPendingAmount(parsed.data.amount);
      fire(parsed.data.amount);
    },
    [fire, phone, copy.amountError]
  );

  const submitOtp = useCallback(
    (code: string): void => {
      if (pendingAmount === null) return;
      setErrorMsg(null);
      fire(pendingAmount, code);
    },
    [fire, pendingAmount]
  );

  // A code-less re-submit: the server re-challenges and sends a fresh code.
  const resendOtp = useCallback((): void => {
    if (pendingAmount === null) return;
    setErrorMsg(null);
    fire(pendingAmount);
  }, [fire, pendingAmount]);

  const reset = useCallback((): void => {
    setPhase("idle");
    setWithdrawalId(null);
    setDeadline(null);
    setPaidAmount(0);
    setPendingAmount(null);
    setOtpExpiry(null);
    setErrorMsg(null);
  }, []);

  return {
    phase,
    submitting: request.isPending,
    secondsLeft,
    paidAmount,
    paused,
    kycBlocked,
    upgrade,
    errorMsg,
    otpExpiry,
    checking: status.isFetching,
    submit,
    submitOtp,
    resendOtp,
    checkStatus,
    reset,
  };
}
