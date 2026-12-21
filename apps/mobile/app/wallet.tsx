import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { useWalletBalance, useWalletTransactions } from "@repo/api-client";
import { apiClient } from "../lib/api-client";
import { depositCopy } from "../lib/deposit-copy";
import { withdrawalCopy } from "../lib/withdrawal-copy";
import { guestCopy } from "../lib/guest-copy";
import { useSession } from "../lib/session";
import { Wordmark } from "../components/Wordmark";
import { AuthButton } from "../components/auth/AuthButton";
import { AuthRequiredScreen } from "../components/auth/AuthRequiredScreen";
import { BalanceCard } from "../components/wallet/BalanceCard";
import { TransactionRow } from "../components/wallet/TransactionRow";

export default function WalletScreen() {
  const router = useRouter();
  const copy = depositCopy();
  const withdrawal = withdrawalCopy();
  const { status } = useSession();
  const signedIn = status === "signedIn";
  // Guests reach /wallet only by deep link or an expired session. Gate BEFORE the
  // authed reads fire — an unauthenticated balance fetch is a guaranteed 401 that
  // would trip the forced-sign-out bridge on a user who was never signed in.
  const balance = useWalletBalance(apiClient, { enabled: signedIn });
  const transactions = useWalletTransactions(apiClient, { enabled: signedIn });
  const rows = transactions.data ?? [];

  // signedOut, not "!signedIn": during the cold-start restore the status is
  // "loading", and a returning user must not be shown a log-in wall mid-check.
  if (status === "signedOut") {
    return <AuthRequiredScreen message={guestCopy().walletMessage} testID="wallet-signed-out" />;
  }

  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="flex-row items-center justify-between px-4 py-3">
          <Wordmark />
          <Text className="font-heading text-base text-text-on-navy">{copy.walletTitle}</Text>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerClassName="p-4 gap-4">
        <BalanceCard
          available={balance.data?.availableAmount ?? null}
          bonus={balance.data?.bonusAmount ?? null}
          availableLabel={copy.availableLabel}
          bonusLabel={copy.bonusLabel}
          loading={balance.isLoading}
        />

        <AuthButton label={copy.depositCta} onPress={() => router.push("/deposit")} testID="wallet-deposit-button" />
        <AuthButton
          label={withdrawal.withdrawCta}
          onPress={() => router.push("/withdraw")}
          variant="ghost"
          testID="wallet-withdraw-button"
        />

        <View className="rounded-xl bg-card border border-card-border p-4 gap-1">
          <Text className="font-heading text-sm text-text">{copy.transactionsTitle}</Text>
          {rows.length === 0 ? (
            <Text className="font-body text-sm text-text-muted py-3" testID="transactions-empty">
              {copy.transactionsEmpty}
            </Text>
          ) : (
            <View>
              {rows.map((entry) => (
                <TransactionRow key={entry.id} entry={entry} />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
