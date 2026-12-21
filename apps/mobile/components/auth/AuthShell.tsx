import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Wordmark } from "../Wordmark";

interface AuthShellProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Anchored to the bottom of the viewport on tall screens (e.g. the footer link). */
  footer?: ReactNode;
}

/**
 * Brand shell shared by the auth screens: navy header + a three-part body.
 *
 * Layout: the content container is `flex-grow`, so on a TALL screen it fills the
 * viewport and the three bands resolve as title → top, form → centred in the space
 * that's left, footer → bottom. Previously everything was top-stacked, leaving the
 * form floating in a large dead area below it. On a SHORT screen (or with the
 * keyboard up) `flex-grow` lets the container exceed the viewport and it simply
 * scrolls — so the same markup handles both without a height query.
 */
export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <View className="flex-1 bg-page">
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} className="bg-topbar">
        <View className="items-center py-3">
          <Wordmark />
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-grow px-5 pt-6 pb-4"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Title block — top */}
          <View className="gap-1">
            <Text className="font-heading text-2xl text-text">{title}</Text>
            {subtitle ? (
              <Text className="font-body text-sm text-text-secondary">{subtitle}</Text>
            ) : null}
          </View>

          {/* Form — centred in the remaining space */}
          <View className="flex-1 justify-center py-8">{children}</View>

          {/* Footer — bottom */}
          {footer ? <View className="pt-2">{footer}</View> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
