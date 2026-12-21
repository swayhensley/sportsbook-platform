import { Linking, Text, View } from "react-native";
import { Mono } from "../Mono";
import { AuthButton } from "../auth/AuthButton";

interface UpgradeRequiredProps {
  title: string;
  body: string;
  cta: string;
  minVersion?: string;
  downloadUrl?: string;
}

/**
 * Forced-upgrade screen for a 426 APP_UPGRADE_REQUIRED (ADR-0008 M2). A designed
 * screen, not a toast: the server floor rejected money endpoints for this client
 * version. The CTA opens the operator download link (details.downloadUrl); if the
 * server omitted a usable URL, the message still stands and the CTA is hidden.
 */
export function UpgradeRequired({ title, body, cta, minVersion, downloadUrl }: UpgradeRequiredProps) {
  const canOpen = Boolean(downloadUrl && /^https?:\/\//.test(downloadUrl));
  return (
    <View className="flex-1 items-center justify-center p-6 gap-4 bg-page" testID="app-upgrade-required">
      <Text className="text-4xl">⬆️</Text>
      <Text className="font-heading text-lg text-text text-center">{title}</Text>
      <Text className="font-body text-sm text-text-secondary text-center">{body}</Text>
      {minVersion ? (
        <Mono className="text-text-muted text-xs" testID="upgrade-min-version">
          v{minVersion}
        </Mono>
      ) : null}
      {canOpen ? (
        <View className="w-full pt-2">
          <AuthButton label={cta} onPress={() => void Linking.openURL(downloadUrl as string)} testID="upgrade-cta" />
        </View>
      ) : null}
    </View>
  );
}
