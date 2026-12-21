/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — Withdraw (M-Pesa B2C)

   The app REQUESTS a payout and renders server truth (ADR-0008 §3). It decides
   nothing: not eligibility, not the amount rules, not when a step-up code is
   needed, not the outcome.

   Gated states come FIRST and are each a designed screen, never a toast:
     1. APP_UPGRADE_REQUIRED (426) → the shared forced-upgrade screen (A4's).
     2. Not VERIFIED              → A7's KycStatusCard, verbatim. The request form
                                    is NOT rendered — a form that cannot succeed is
                                    a dead end, and the app can never grant KYC.
     3. WITHDRAWALS_PAUSED (503)  → amber "funds are safe" banner + disabled submit.
                                    Per RUNBOOK §3 this is the FIRST money-state the
                                    cohort meets (deposits go live before payouts),
                                    so it must read as policy, not breakage. It is
                                    only knowable by asking: the kill-switch read
                                    route is admin-only, so — exactly as web and A4
                                    do — it surfaces from the 503 on submit.
   ───────────────────────────────────────────── */

import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { useProfile } from "@repo/api-client";
import { apiClient } from "../lib/api-client";
import { useSession } from "../lib/session";
import { useWithdrawal } from "../hooks/useWithdrawal";
import { withdrawalCopy } from "../lib/withdrawal-copy";
import { accountCopy } from "../lib/account-copy";
import { guestCopy } from "../lib/guest-copy";
import { AuthRequiredScreen } from "../components/auth/AuthRequiredScreen";
import { KycStatusCard } from "../components/account/KycStatusCard";
import { WithdrawForm } from "../components/wallet/WithdrawForm";
import { WithdrawOtpStep, WithdrawPending, WithdrawResult } from "../components/wallet/WithdrawStatus";
import { UpgradeRequired } from "../components/wallet/UpgradeRequired";

export default function WithdrawScreen() {
  const router = useRouter();
  const copy = withdrawalCopy();
  const account = accountCopy();
  const { status: sessionStatus, user: sessionUser } = useSession();

  const profileQuery = useProfile(apiClient, { enabled: sessionStatus === "signedIn" });
  const profile = profileQuery.data ?? sessionUser;
  const phone = profile?.phone ?? "";

  const withdrawal = useWithdrawal(phone);
  const [amount, setAmount] = useState("");

  // A 403 KYC_REQUIRED means our copy of verificationStatus is stale — the server
  // is the authority, so re-read it rather than inventing a local gate.
  const { kycBlocked } = withdrawal;
  const refetchProfile = profileQuery.refetch;
  useEffect(() => {
    if (kycBlocked) void refetchProfile();
  }, [kycBlocked, refetchProfile]);

  // 0. Signed out — a guest has no payout destination and no balance to pay out.
  //    Gated ahead of everything else: the states below all describe an ACCOUNT's
  //    standing (version, KYC), which is meaningless without one.
  if (sessionStatus === "signedOut") {
    return <AuthRequiredScreen message={guestCopy().walletMessage} testID="withdraw-signed-out" />;
  }

  // 1. Forced upgrade — a full-screen designed state (426).
  if (withdrawal.upgrade) {
    return (
      <UpgradeRequired
        title={copy.upgradeTitle}
        body={copy.upgradeBody}
        cta={copy.upgradeCta}
        minVersion={withdrawal.upgrade.minVersion}
        downloadUrl={withdrawal.upgrade.downloadUrl}
      />
    );
  }

  const verified = profile?.verificationStatus === "VERIFIED";
  const isTerminal =
    withdrawal.phase === "completed" || withdrawal.phase === "failed" || withdrawal.phase === "timeout";

  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="flex-row items-center gap-3 px-4 py-3">
          <Pressable onPress={() => router.back()} accessibilityRole="button" testID="withdraw-back" hitSlop={8}>
            <Text className="text-text-on-navy text-lg">‹</Text>
          </Pressable>
          <View>
            <Text className="font-heading text-base text-text-on-navy">{copy.withdrawTitle}</Text>
            <Text className="font-body text-[11px] text-text-on-navy opacity-70">{copy.withdrawSubtitle}</Text>
          </View>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerClassName="p-4 gap-4">
        {!profile && profileQuery.isLoading ? (
          // Skeleton, never a spinner (brand law).
          <View className="gap-3" testID="withdraw-skeleton">
            <View className="h-4 w-1/3 rounded bg-divider" />
            <View className="h-12 w-full rounded bg-divider" />
            <View className="h-12 w-full rounded bg-divider" />
          </View>
        ) : !verified ? (
          // 2. The KYC gate — A7's card, verbatim, with its own next-action line.
          // No request UI: this form could not succeed, and the app cannot grant KYC.
          <View className="gap-3" testID="withdraw-kyc-gate">
            <Text className="font-heading text-base text-text">{copy.kycGateTitle}</Text>
            {profile ? <KycStatusCard status={profile.verificationStatus} copy={account} /> : null}
          </View>
        ) : withdrawal.phase === "otp" ? (
          <WithdrawOtpStep
            copy={copy}
            phone={phone}
            expiresIn={withdrawal.otpExpiry}
            onSubmit={withdrawal.submitOtp}
            onResend={withdrawal.resendOtp}
            submitting={withdrawal.submitting}
            errorMsg={withdrawal.errorMsg}
          />
        ) : withdrawal.phase === "pending" ? (
          <WithdrawPending copy={copy} secondsLeft={withdrawal.secondsLeft} />
        ) : isTerminal ? (
          <WithdrawResult
            copy={copy}
            phase={withdrawal.phase as "completed" | "failed" | "timeout"}
            paidAmount={withdrawal.paidAmount}
            onReset={withdrawal.reset}
            onCheckStatus={withdrawal.checkStatus}
            checking={withdrawal.checking}
          />
        ) : (
          <WithdrawForm
            copy={copy}
            amount={amount}
            onAmountChange={setAmount}
            phone={phone}
            onSubmit={() => withdrawal.submit(amount)}
            submitting={withdrawal.submitting}
            paused={withdrawal.paused}
            errorMsg={withdrawal.errorMsg}
          />
        )}
      </ScrollView>
    </View>
  );
}
