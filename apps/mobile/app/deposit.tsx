import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { useSession } from "../lib/session";
import { useMpesaDeposit } from "../hooks/useMpesaDeposit";
import { depositCopy } from "../lib/deposit-copy";
import { guestCopy } from "../lib/guest-copy";
import { AuthRequiredScreen } from "../components/auth/AuthRequiredScreen";
import { DepositForm } from "../components/wallet/DepositForm";
import { DepositPending, DepositResult } from "../components/wallet/DepositStatus";
import { UpgradeRequired } from "../components/wallet/UpgradeRequired";

export default function DepositScreen() {
  const router = useRouter();
  const { status, user } = useSession();
  const copy = depositCopy();
  const deposit = useMpesaDeposit();

  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState("");

  // Default the number from the session profile; the field stays editable and
  // uses the SHARED normalisation on submit (07xx/01xx/+254 — reuse, not reinvent).
  useEffect(() => {
    if (user?.phone) setPhone(user.phone);
  }, [user?.phone]);

  // A guest cannot deposit: an STK push needs an account to credit. Prompt rather
  // than render a form whose submit is a certain 401.
  if (status === "signedOut") {
    return <AuthRequiredScreen message={guestCopy().walletMessage} testID="deposit-signed-out" />;
  }

  // Forced-upgrade is a full-screen designed state (426 APP_UPGRADE_REQUIRED).
  if (deposit.upgrade) {
    return (
      <UpgradeRequired
        title={copy.upgradeTitle}
        body={copy.upgradeBody}
        cta={copy.upgradeCta}
        minVersion={deposit.upgrade.minVersion}
        downloadUrl={deposit.upgrade.downloadUrl}
      />
    );
  }

  const isTerminal = deposit.phase === "completed" || deposit.phase === "failed" || deposit.phase === "timeout";

  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="flex-row items-center gap-3 px-4 py-3">
          <Pressable onPress={() => router.back()} accessibilityRole="button" testID="deposit-back" hitSlop={8}>
            <Text className="text-text-on-navy text-lg">‹</Text>
          </Pressable>
          <View>
            <Text className="font-heading text-base text-text-on-navy">{copy.depositTitle}</Text>
            <Text className="font-body text-[11px] text-text-on-navy opacity-70">{copy.depositSubtitle}</Text>
          </View>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerClassName="p-4">
        {deposit.phase === "pending" ? (
          <DepositPending copy={copy} secondsLeft={deposit.secondsLeft} />
        ) : isTerminal ? (
          <DepositResult
            copy={copy}
            phase={deposit.phase as "completed" | "failed" | "timeout"}
            creditedAmount={deposit.creditedAmount}
            onReset={deposit.reset}
            onCheckStatus={deposit.checkStatus}
            checking={deposit.checking}
          />
        ) : (
          <DepositForm
            copy={copy}
            amount={amount}
            onAmountChange={setAmount}
            phone={phone}
            onPhoneChange={setPhone}
            onSubmit={() => deposit.submit(amount, phone)}
            submitting={deposit.submitting}
            paused={deposit.paused}
            errorMsg={deposit.errorMsg}
          />
        )}
      </ScrollView>
    </View>
  );
}
