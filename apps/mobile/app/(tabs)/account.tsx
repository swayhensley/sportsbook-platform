/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — Account (profile · KYC status · session)

   Render-only. Shows the server's profile + KYC `verificationStatus` verbatim;
   verification is admin/manual (ADR-0008 §3) — the app never grants it, and
   there is no in-app document-submit step. Session controls reuse A3's signOut
   (revoke + clear keystore + flush cache); the app version shown is the exact
   value the M2 header sends, so support can read it off the screen.

   Freshness = A6 idiom: fetch-on-mount + pull-to-refresh + refetch-on-focus, no
   polling — KYC changes are admin-driven, minutes/hours-scale.
   ───────────────────────────────────────────── */

import { useCallback, useRef, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useRouter } from "expo-router";
import { useProfile } from "@repo/api-client";
import { apiClient, APP_VERSION } from "../../lib/api-client";
import { useSession } from "../../lib/session";
import { accountCopy } from "../../lib/account-copy";
import { guestCopy } from "../../lib/guest-copy";
import { formatTxDate } from "../../lib/format";
import { Wordmark } from "../../components/Wordmark";
import { Mono } from "../../components/Mono";
import { AuthButton } from "../../components/auth/AuthButton";
import { SignedOutState } from "../../components/auth/SignedOutState";
import { KycStatusCard } from "../../components/account/KycStatusCard";

export default function AccountScreen() {
  const router = useRouter();
  const copy = accountCopy();
  const guest = guestCopy();
  const { status, user: sessionUser, signOut } = useSession();
  // Don't fetch the profile when signed out — after logout the session flips to
  // signedOut and the cache is flushed; a disabled query stays empty instead of
  // re-fetching a just-revoked identity.
  const query = useProfile(apiClient, { enabled: status === "signedIn" });
  const [signingOut, setSigningOut] = useState(false);

  // Refetch on focus (returning to the tab) — skip the first focus, covered by
  // the mount fetch, to avoid a redundant call. App-foreground refetch rides the
  // focusManager↔AppState bridge in app/_layout.
  const refetchRef = useRef(query.refetch);
  refetchRef.current = query.refetch;
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) void refetchRef.current();
      focusedOnce.current = true;
    }, [])
  );

  // Show the live profile; fall back to the session user (set at sign-in) so the
  // screen is populated immediately while the query refreshes.
  const profile = query.data ?? sessionUser;

  async function handleSignOut(): Promise<void> {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut(); // A3: revoke server-side, clear keystore + query cache.
    } finally {
      setSigningOut(false);
    }
  }

  const fullName = [profile?.profile?.firstName, profile?.profile?.lastName].filter(Boolean).join(" ");

  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="flex-row items-center justify-between px-4 py-3">
          <Wordmark />
          <Text className="font-heading text-base text-text-on-navy">{copy.title}</Text>
        </View>
      </SafeAreaView>

      {/* Guest: a designed invitation, not an empty profile card full of em-dashes
          (and no pull-to-refresh onto a disabled query).
          Keyed on signedOut, NOT on "not signedIn" — during the cold-start restore
          the status is "loading", and showing a log-in prompt to a user who IS
          signed in, for as long as the token check takes, is its own bug. */}
      {status === "signedOut" ? (
        <SignedOutState icon="👤" message={guest.accountMessage} testID="account-signed-out" />
      ) : (
      <ScrollView
        testID="account-scroll"
        contentContainerClassName="p-4 gap-4 pb-28"
        refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={() => void query.refetch()} />}
      >
        {!profile && query.isLoading ? (
          <AccountSkeleton />
        ) : !profile && query.isError ? (
          <View className="rounded-lg border border-card-border bg-card p-4" testID="account-error">
            <Text className="font-body text-xs text-text-muted">{copy.loadError}</Text>
          </View>
        ) : (
          <>
            {/* Profile */}
            <View className="rounded-lg border border-card-border bg-card p-4 gap-3" testID="account-profile">
              <Text className="font-heading text-sm text-text">{copy.profileTitle}</Text>
              <Field label={copy.signedInAs}>
                <Mono className="text-text text-sm" testID="account-phone">{profile?.phone ?? "—"}</Mono>
              </Field>
              <Field label={copy.nameLabel}>
                <Text className="font-body text-sm text-text" testID="account-name">
                  {fullName || copy.nameFallback}
                </Text>
              </Field>
              {profile?.createdAt ? (
                <Field label={copy.memberSince}>
                  <Mono className="text-text text-sm" testID="account-member-since">{formatTxDate(profile.createdAt)}</Mono>
                </Field>
              ) : null}
              {profile?.publicId ? (
                <Field label={copy.accountId}>
                  <Mono className="text-text-secondary text-xs" testID="account-public-id">{profile.publicId}</Mono>
                </Field>
              ) : null}
            </View>

            {/* KYC status */}
            {profile ? <KycStatusCard status={profile.verificationStatus} copy={copy} /> : null}

            {/* Session controls */}
            <View className="rounded-lg border border-card-border bg-card p-4 gap-3" testID="account-session">
              <Text className="font-heading text-sm text-text">{copy.sessionTitle}</Text>
              <AuthButton label={copy.walletLink} onPress={() => router.push("/wallet")} testID="account-wallet-button" />
              <AuthButton
                label={signingOut ? copy.loggingOut : copy.logout}
                onPress={handleSignOut}
                loading={signingOut}
                variant="ghost"
                testID="logout-button"
              />
              <View className="flex-row items-center justify-between pt-1">
                <Text className="font-body text-[11px] text-text-muted">{copy.appVersionLabel}</Text>
                <Mono className="text-text-muted text-[11px]" testID="account-app-version">v{APP_VERSION}</Mono>
              </View>
            </View>
          </>
        )}
      </ScrollView>
      )}
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="flex-row items-center justify-between">
      <Text className="font-body text-xs text-text-muted">{label}</Text>
      {children}
    </View>
  );
}

function AccountSkeleton() {
  return (
    <View className="gap-4" testID="account-skeleton">
      {[0, 1, 2].map((i) => (
        <View key={i} className="rounded-lg border border-card-border bg-card p-4 gap-3">
          <View className="h-3 w-1/3 rounded bg-divider" />
          <View className="h-4 w-2/3 rounded bg-divider" />
          <View className="h-4 w-1/2 rounded bg-divider" />
        </View>
      ))}
    </View>
  );
}
