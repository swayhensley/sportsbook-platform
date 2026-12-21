/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — money-screen auth gate

   Guest browsing means /wallet, /deposit and /withdraw are now reachable while
   signed out (a deep link, or a session that expired on the way in). Each of them
   early-returns this screen instead of rendering a form that cannot succeed.

   This is a UX gate, NOT a security control: the API authenticates every money
   route regardless (ADR-0008 §3). Nothing here decides who may move money — it
   only decides what a guest is shown instead of a guaranteed 401.
   ───────────────────────────────────────────── */

import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Wordmark } from "../Wordmark";
import { SignedOutState } from "./SignedOutState";

interface AuthRequiredScreenProps {
  message: string;
  testID?: string;
}

export function AuthRequiredScreen({ message, testID }: AuthRequiredScreenProps) {
  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="items-center py-3">
          <Wordmark />
        </View>
      </SafeAreaView>
      <SignedOutState icon="🔒" message={message} testID={testID} />
    </View>
  );
}
