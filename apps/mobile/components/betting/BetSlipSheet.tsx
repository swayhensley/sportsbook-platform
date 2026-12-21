/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — bet-slip bottom sheet

   Mirrors apps/web/components/layout/BetSlip.tsx semantics: single/multi, KES
   stake presets + custom (shared validation via PlaceBetSchema), potential-return
   DISPLAY from the SHARED calc (@repo/shared potentialReturn), and every
   placement response state. The app computes NO betting math of its own and never
   decides placement — POST /bets/place is canonical (ADR-0008 §3).
   ───────────────────────────────────────────── */

import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import {
  usePlaceBet,
  useWalletBalance,
  useBonusGrant,
  mapPlacementRejection,
  GENERIC_REJECTION,
  PlacementError,
} from "@repo/api-client";
import { APP_UPGRADE_REQUIRED_CODE } from "@repo/shared";
import type { PlaceBetRequest, PlaceBetResponse, AppUpgradeRequiredDetailsParsed } from "@repo/shared";
import { apiClient } from "../../lib/api-client";
import { useBetSlip, MIN_STAKE } from "../../lib/betslip";
import { useSession } from "../../lib/session";
import { depositCopy } from "../../lib/deposit-copy";
import { guestCopy } from "../../lib/guest-copy";
import { Mono } from "../Mono";
import { AuthButton } from "../auth/AuthButton";
import { SignedOutState } from "../auth/SignedOutState";
import { UpgradeRequired } from "../wallet/UpgradeRequired";
import { formatKes } from "../../lib/format";

const STAKE_PRESETS = [50, 100, 200, 500, 1000] as const; // mirrors web QUICK_STAKES

type Rejection =
  | { kind: "insufficient" | "odds" | "bonus" | "generic"; message: string }
  | null;

function newIdempotencyKey(): string {
  return `bet-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function BetSlipSheet() {
  const router = useRouter();
  const slip = useBetSlip();
  const { status } = useSession();
  const signedIn = status === "signedIn";
  const guest = guestCopy();

  // Balance + bonus are AUTHED reads: a guest must never fire them (a guaranteed
  // 401 that buys nothing and would trip the forced-sign-out bridge). Gate them
  // on a live session as well as an open sheet.
  const balance = useWalletBalance(apiClient, { enabled: slip.isOpen && signedIn });
  const bonusGrant = useBonusGrant(apiClient, { enabled: slip.isOpen && signedIn });
  const placeBet = usePlaceBet(apiClient);
  const copy = depositCopy();

  const [receipt, setReceipt] = useState<PlaceBetResponse | null>(null);
  const [rejection, setRejection] = useState<Rejection>(null);
  const [upgrade, setUpgrade] = useState<AppUpgradeRequiredDetailsParsed | null>(null);
  const [authPrompt, setAuthPrompt] = useState(false);

  // The guest came back signed in — restore the slip they were holding. The
  // selections and stake were never cleared; this just re-opens the sheet over
  // the tabs so the placement continues where it left off.
  const { pendingAuth, resumeAfterAuth } = slip;
  useEffect(() => {
    if (signedIn && pendingAuth) {
      setAuthPrompt(false);
      resumeAfterAuth();
    }
  }, [signedIn, pendingAuth, resumeAfterAuth]);

  function close(): void {
    setRejection(null);
    setAuthPrompt(false);
    slip.close();
  }

  function done(): void {
    setReceipt(null);
    setRejection(null);
    setUpgrade(null);
    slip.reset();
  }

  function submit(): void {
    setRejection(null);
    // A guest can build a slip freely (it is client state) but cannot place it.
    // Show the prompt INSTEAD of posting: firing an unauthenticated /bets/place
    // would just earn a 401 and surface as a rejection, which reads like the bet
    // was refused rather than "we don't know who you are yet".
    //
    // While the session is still restoring ("loading") we do NEITHER — placing
    // would race the token, and prompting would ask a signed-in user to log in.
    if (!signedIn) {
      if (status === "signedOut") setAuthPrompt(true);
      return;
    }
    const payload: PlaceBetRequest = {
      type: slip.count > 1 && slip.mode === "multi" ? "MULTI" : "SINGLE",
      stakeAmount: slip.stakeInput,
      selections: slip.selections.map((s) => ({ selectionId: s.selectionId, acceptedOdds: String(s.odds) })),
      idempotencyKey: newIdempotencyKey(),
    };
    placeBet.mutate(payload, {
      onSuccess: (data) => setReceipt(data),
      onError: (err) => classify(err),
    });
  }

  function classify(err: unknown): void {
    if (err instanceof PlacementError) {
      if (err.code === APP_UPGRADE_REQUIRED_CODE) {
        const d = err.details as { minVersion?: string; downloadUrl?: string } | undefined;
        setUpgrade({ minVersion: d?.minVersion ?? "", downloadUrl: d?.downloadUrl ?? "" });
        return;
      }
      if (err.code === "INSUFFICIENT_FUNDS") {
        setRejection({ kind: "insufficient", message: mapPlacementRejection(err.code, err.details) });
      } else if (err.code === "ODDS_CHANGED") {
        setRejection({ kind: "odds", message: "Odds changed since you added this selection. Refresh the odds and try again." });
      } else if (err.code === "BONUS_STAKE_EXCEEDS" || err.code === "BONUS_MIN_ODDS") {
        setRejection({ kind: "bonus", message: mapPlacementRejection(err.code, err.details) });
      } else {
        setRejection({ kind: "generic", message: GENERIC_REJECTION });
      }
      return;
    }
    setRejection({ kind: "generic", message: GENERIC_REJECTION });
  }

  if (!slip.isOpen) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View className="flex-1 justify-end bg-black/40">
        <View className="rounded-t-xl bg-page" style={{ height: "85%" }} testID="betslip-sheet">
          {authPrompt ? (
            <View className="flex-1">
              <View className="flex-row items-center justify-between px-4 py-3 border-b border-card-border">
                <Text className="font-heading text-base text-text">{guest.slipTitle}</Text>
                <Pressable onPress={close} testID="betslip-close" hitSlop={8}>
                  <Text className="text-text-muted text-lg">✕</Text>
                </Pressable>
              </View>
              {/* requireAuth holds the slip and dismisses the sheet, so the Modal
                  does not float over the login form on the way out. */}
              <SignedOutState
                icon="🎟️"
                message={guest.slipBody}
                onBeforeNavigate={slip.requireAuth}
                testID="slip-auth-prompt"
              />
            </View>
          ) : upgrade ? (
            <UpgradeRequired
              title={copy.upgradeTitle}
              body={copy.upgradeBody}
              cta={copy.upgradeCta}
              minVersion={upgrade.minVersion}
              downloadUrl={upgrade.downloadUrl}
            />
          ) : receipt ? (
            <Confirmation receipt={receipt} onDone={done} onViewBets={() => { done(); router.push("/(tabs)/my-bets"); }} />
          ) : (
            <SlipForm
              slip={slip}
              signedIn={signedIn}
              rejection={rejection}
              submitting={placeBet.isPending}
              hasLiveGrant={Boolean(bonusGrant.data)}
              bonusAmount={balance.data?.bonusAmount ?? "0"}
              onClose={close}
              onSubmit={submit}
              onDeposit={() => { close(); router.push("/deposit"); }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

// ── Slip form ───────────────────────────────────────────────────────────────

interface SlipFormProps {
  slip: ReturnType<typeof useBetSlip>;
  signedIn: boolean;
  rejection: Rejection;
  submitting: boolean;
  hasLiveGrant: boolean;
  bonusAmount: string;
  onClose: () => void;
  onSubmit: () => void;
  onDeposit: () => void;
}

function SlipForm({ slip, signedIn, rejection, submitting, hasLiveGrant, bonusAmount, onClose, onSubmit, onDeposit }: SlipFormProps) {
  const multi = slip.count > 1;
  // A guest only needs a SELECTION to be invited to log in — holding the CTA
  // disabled until they also enter a valid stake would hide the auth prompt
  // behind a dead button. Once signed in, the real stake validation applies.
  const canSubmit = signedIn ? slip.isValid : slip.count > 0;
  return (
    <View className="flex-1">
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-card-border">
        <Text className="font-heading text-base text-text">Bet slip · {slip.count}</Text>
        <Pressable onPress={onClose} testID="betslip-close" hitSlop={8}>
          <Text className="text-text-muted text-lg">✕</Text>
        </Pressable>
      </View>

      <ScrollView className="flex-1" contentContainerClassName="p-4 gap-3">
        {multi ? (
          <View className="flex-row gap-2">
            {(["single", "multi"] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => slip.setMode(m)}
                testID={`slip-mode-${m}`}
                className={`h-9 flex-1 items-center justify-center rounded-md ${slip.mode === m ? "bg-primary" : "bg-card border border-card-border"}`}
              >
                <Text className={`font-body text-xs ${slip.mode === m ? "text-text-on-navy" : "text-text-secondary"}`}>
                  {m === "single" ? "Singles" : "Multibet"}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {slip.selections.map((s) => (
          <View key={s.selectionId} className="bg-card border border-card-border rounded-md p-3 flex-row items-center justify-between" testID={`slip-row-${s.selectionId}`}>
            <View className="flex-1 pr-2">
              <Text className="font-body text-xs text-text" numberOfLines={1}>{s.homeTeam} v {s.awayTeam}</Text>
              <Text className="font-body text-[11px] text-text-muted">{s.marketName} · {s.market}</Text>
            </View>
            <Mono className="text-odds-text text-sm mr-3">{s.odds.toFixed(2)}</Mono>
            <Pressable onPress={() => slip.removeSelection(s.selectionId)} testID={`slip-remove-${s.selectionId}`} hitSlop={8}>
              <Text className="text-state-red text-sm">Remove</Text>
            </Pressable>
          </View>
        ))}

        {hasLiveGrant ? (
          <View className="rounded-md bg-gold/10 border border-gold/30 p-2.5" testID="paying-with-bonus">
            <Text className="font-body text-[11px] text-text-secondary">
              Paying with bonus first — bonus balance <Mono className="text-text">{formatKes(bonusAmount)}</Mono>.
            </Text>
          </View>
        ) : null}

        <Text className="font-body text-[11px] text-text-muted uppercase mt-1">Stake (KES)</Text>
        <View className="flex-row flex-wrap gap-2">
          {STAKE_PRESETS.map((amt) => (
            <Pressable
              key={amt}
              onPress={() => slip.setStake(String(amt))}
              testID={`stake-preset-${amt}`}
              className={`h-11 min-w-[64px] items-center justify-center rounded-md px-3 ${Number(slip.stakeInput) === amt ? "bg-orange" : "bg-card border border-card-border"}`}
            >
              <Mono className={Number(slip.stakeInput) === amt ? "text-text-on-navy text-sm" : "text-text text-sm"}>{amt}</Mono>
            </Pressable>
          ))}
        </View>
        <TextInput
          testID="stake-input"
          keyboardType="number-pad"
          placeholder={`Min ${MIN_STAKE}`}
          value={slip.stakeInput}
          onChangeText={slip.setStake}
          className="h-11 rounded-md border border-card-border bg-card px-3 font-mono text-text"
        />

        {rejection ? (
          <View className="rounded-md border border-state-red/30 bg-state-red/10 p-2.5" testID={`slip-rejection-${rejection.kind}`}>
            <Text className="font-body text-xs text-state-red">{rejection.message}</Text>
            {rejection.kind === "insufficient" ? (
              <Pressable onPress={onDeposit} testID="slip-deposit-cta" className="mt-2">
                <Text className="font-heading text-xs text-primary">Deposit now →</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <View className="border-t border-card-border p-4 gap-2">
        <View className="flex-row items-center justify-between">
          <Text className="font-body text-xs text-text-muted">{multi ? "Total odds" : "Odds"}</Text>
          <Mono className="text-text text-sm" testID="slip-total-odds">{slip.totalOdds.toFixed(2)}</Mono>
        </View>
        <View className="flex-row items-center justify-between">
          <Text className="font-body text-xs text-text-muted">Potential return</Text>
          <Mono className="text-gold text-base" testID="slip-potential-return">{formatKes(slip.potentialReturn)}</Mono>
        </View>
        <AuthButton
          label={submitting ? "Placing…" : "Place bet"}
          onPress={onSubmit}
          loading={submitting}
          disabled={!canSubmit}
          testID="slip-place-bet"
        />
      </View>
    </View>
  );
}

// ── Confirmation ────────────────────────────────────────────────────────────

function Confirmation({ receipt, onDone, onViewBets }: { receipt: PlaceBetResponse; onDone: () => void; onViewBets: () => void }) {
  return (
    <View className="flex-1 items-center justify-center p-6 gap-3" testID="slip-placed">
      <Text className="text-4xl">✅</Text>
      <Text className="font-heading text-base text-text">Bet placed</Text>
      <View className="w-full gap-1 rounded-md bg-card border border-card-border p-4">
        <Row label="Stake" value={formatKes(receipt.stakeAmount)} />
        <Row label="Total odds" value={receipt.totalOdds} testID="placed-total-odds" />
        <Row label="Potential payout" value={formatKes(receipt.potentialPayout)} testID="placed-payout" />
      </View>
      <Text className="font-body text-[11px] text-text-muted">Track it under My Bets.</Text>
      <View className="w-full gap-2 pt-1">
        <AuthButton label="View in My Bets" onPress={onViewBets} testID="slip-view-bets" />
        <AuthButton label="Done" onPress={onDone} variant="ghost" testID="slip-done" />
      </View>
    </View>
  );
}

function Row({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View className="flex-row items-center justify-between py-0.5">
      <Text className="font-body text-xs text-text-muted">{label}</Text>
      <Mono className="text-text text-sm" testID={testID}>{value}</Mono>
    </View>
  );
}
