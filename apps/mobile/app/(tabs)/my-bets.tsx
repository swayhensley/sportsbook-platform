/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — My Bets (slip history + settlement outcomes)

   Render-only: the list shows the server's slips, numbers, and stated statuses
   verbatim. Settlement is server-owned (ADR-0008 §3) — the client never infers
   an outcome or recomputes a payout.

   Freshness matches the settlement cadence (minutes, not seconds): fetch-on-
   mount + pull-to-refresh + refetch-on-focus. No polling timer — this screen
   reconciles on attention, and app-foreground refetch is handled by the
   focusManager↔AppState bridge in app/_layout.
   ───────────────────────────────────────────── */

import { useCallback, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useRouter } from "expo-router";
import { usePlayerBets } from "@repo/api-client";
import type { BetSlipItem } from "@repo/shared";
import { apiClient } from "../../lib/api-client";
import { betCopy } from "../../lib/bet-copy";
import { guestCopy } from "../../lib/guest-copy";
import { useSession } from "../../lib/session";
import { Wordmark } from "../../components/Wordmark";
import { AuthButton } from "../../components/auth/AuthButton";
import { SignedOutState } from "../../components/auth/SignedOutState";
import { BetHistoryRow } from "../../components/betting/BetHistoryRow";
import { BetHistorySkeleton } from "../../components/betting/BetHistorySkeleton";

const PAGE_SIZE = 20;

type Tab = "open" | "settled";

// Mirror apps/web/app/bets: the Open tab queries status=ACCEPTED; the Settled
// tab queries unfiltered and drops still-open slips client-side.
const OPEN_STATUS = "ACCEPTED";
const STILL_OPEN = new Set(["ACCEPTED", "PENDING", "OPEN"]);

export default function MyBetsScreen() {
  const router = useRouter();
  const copy = betCopy();
  const guest = guestCopy();
  const { status: sessionStatus } = useSession();
  const signedIn = sessionStatus === "signedIn";
  // "loading" (cold-start restore in flight) is NOT signed out — showing a
  // log-in prompt to a returning user while their token is being checked would
  // be a worse bug than the one guest mode fixes.
  const signedOut = sessionStatus === "signedOut";
  const [tab, setTab] = useState<Tab>("open");
  const [page, setPage] = useState(1);

  // Bet history is per-player and authed. A guest has none by definition, so the
  // query is disabled rather than fired-and-401'd: a disabled query never enters
  // isLoading, which is what keeps the guest state a DESIGNED screen instead of a
  // spinner that resolves into an error.
  const query = usePlayerBets(
    apiClient,
    { page, limit: PAGE_SIZE, status: tab === "open" ? OPEN_STATUS : undefined },
    { enabled: signedIn }
  );

  // Refetch when the screen regains focus (returning from a detail or another
  // tab) — but skip the very first focus, which the query's own mount fetch
  // already covers, to avoid a redundant double-fetch.
  const refetchRef = useRef(query.refetch);
  refetchRef.current = query.refetch;
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) void refetchRef.current();
      focusedOnce.current = true;
    }, [])
  );

  const raw = query.data ?? [];
  const slips: BetSlipItem[] = tab === "settled" ? raw.filter((b) => !STILL_OPEN.has(b.status)) : raw;
  // hasMore is computed off the RAW page length (mirrors web) so the settled
  // client-filter never hides a next page.
  const hasMore = raw.length === PAGE_SIZE;

  function switchTab(next: Tab): void {
    setTab(next);
    setPage(1);
  }

  function openDetail(id: string): void {
    router.push({ pathname: "/bets/[id]", params: { id } });
  }

  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="flex-row items-center justify-between px-4 py-3">
          <Wordmark />
          <Text className="font-heading text-base text-text-on-navy">{copy.title}</Text>
        </View>
        {/* Open/Settled filter a list the guest cannot have — hide it rather than
            offer two tabs onto the same empty state. */}
        {!signedOut ? (
          <View className="flex-row px-2">
            {(["open", "settled"] as const).map((t) => (
              <Pressable
                key={t}
                testID={`mybets-tab-${t}`}
                onPress={() => switchTab(t)}
                className={`flex-1 items-center border-b-2 py-2.5 ${tab === t ? "border-primary-cta" : "border-transparent"}`}
              >
                <Text className={`font-heading text-xs ${tab === t ? "text-text-on-navy" : "text-text-muted"}`}>
                  {t === "open" ? copy.tabOpen : copy.tabSettled}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </SafeAreaView>

      {signedOut ? (
        <SignedOutState icon="🎫" message={guest.myBetsMessage} testID="mybets-signed-out" />
      ) : query.isLoading || !signedIn ? (
        <BetHistorySkeleton />
      ) : query.isError ? (
        <ScrollView
          contentContainerClassName="pb-28"
          refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={() => void query.refetch()} />}
        >
          <View className="items-center gap-2 px-6 py-10" testID="mybets-error">
            <Text className="font-heading text-sm text-text">{copy.errorTitle}</Text>
            <Text className="font-body text-xs text-text-muted text-center">{copy.errorBody}</Text>
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          testID="mybets-scroll"
          contentContainerClassName="pb-28"
          refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={() => void query.refetch()} />}
        >
          {slips.length === 0 ? (
            <View className="items-center gap-3 px-6 py-16" testID="mybets-empty">
              <Text className="font-heading text-sm text-text">
                {tab === "open" ? copy.emptyOpenTitle : copy.emptySettledTitle}
              </Text>
              <Text className="font-body text-xs text-text-muted text-center">
                {tab === "open" ? copy.emptyOpenBody : copy.emptySettledBody}
              </Text>
              <View className="pt-2">
                <AuthButton label={copy.emptyCta} onPress={() => router.push("/(tabs)/sports")} testID="mybets-empty-cta" />
              </View>
            </View>
          ) : (
            <>
              {slips.map((slip) => (
                <BetHistoryRow key={slip.id} slip={slip} onPress={openDetail} />
              ))}
              {(page > 1 || hasMore) && (
                <View className="flex-row items-center justify-between px-4 py-4">
                  <Pressable
                    testID="mybets-prev"
                    disabled={page === 1}
                    onPress={() => setPage((p) => Math.max(p - 1, 1))}
                    className={`rounded-md px-4 py-2 ${page === 1 ? "opacity-40" : "bg-card border border-card-border"}`}
                  >
                    <Text className="font-body text-xs text-text">← {copy.prev}</Text>
                  </Pressable>
                  <Text className="font-mono text-xs text-text-muted">{copy.page(page)}</Text>
                  <Pressable
                    testID="mybets-next"
                    disabled={!hasMore}
                    onPress={() => setPage((p) => p + 1)}
                    className={`rounded-md px-4 py-2 ${!hasMore ? "opacity-40" : "bg-card border border-card-border"}`}
                  >
                    <Text className="font-body text-xs text-text">{copy.next} →</Text>
                  </Pressable>
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}
