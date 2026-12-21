import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { AuthTokens, AuthUser } from "@repo/shared";
import { apiClient } from "../../lib/api-client";
import { useSession } from "../../lib/session";
import { mapAuthError, retryAfterFrom } from "../../lib/auth-errors";
import {
  getRegistrationDraft,
  clearRegistrationDraft,
} from "../../lib/pending-registration";
import { useCountdown } from "../../hooks/useCountdown";
import { AuthShell } from "../../components/auth/AuthShell";
import { AuthButton } from "../../components/auth/AuthButton";
import { AuthError } from "../../components/auth/AuthError";
import { OtpInput } from "../../components/auth/OtpInput";
import { Mono } from "../../components/Mono";

// Courtesy client cooldown between sends (the API also enforces its own limit;
// a 429 overrides this with the authoritative retry-after).
const RESEND_COOLDOWN_SECS = 30;

type LoginResponse = { success: true; tokens: AuthTokens; user: AuthUser };

export default function VerifyScreen() {
  const router = useRouter();
  const { signIn } = useSession();
  const draft = getRegistrationDraft();

  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const { secondsLeft, start } = useCountdown();

  // No draft (deep link / reload) → back to register. A code was already sent
  // from the register step, so seed the resend cooldown on mount.
  useEffect(() => {
    if (!draft) {
      router.replace("/(auth)/register");
      return;
    }
    start(RESEND_COOLDOWN_SECS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitVerify(otpCode: string): Promise<void> {
    if (submitting || !draft) return;
    setError(null);
    setSubmitting(true);
    try {
      // register() verifies the OTP and creates the account (no tokens returned).
      await apiClient.post("/auth/register", { ...draft, otpCode });
      // Immediately establish a session with the just-set credentials.
      const res = await apiClient.post<LoginResponse>("/auth/login", {
        identifier: draft.phone,
        password: draft.password,
      });
      clearRegistrationDraft();
      await signIn(res.tokens, res.user);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend(): Promise<void> {
    if (resending || secondsLeft > 0 || !draft) return;
    setError(null);
    setResending(true);
    try {
      await apiClient.post("/auth/otp/send", { phone: draft.phone });
      start(RESEND_COOLDOWN_SECS);
    } catch (err) {
      // Surface the API's cooldown as the countdown when throttled.
      const retryAfter = retryAfterFrom(err);
      if (retryAfter != null) start(retryAfter);
      setError(mapAuthError(err));
    } finally {
      setResending(false);
    }
  }

  if (!draft) return null;

  return (
    <AuthShell title="Verify your phone" subtitle={`Enter the 6-digit code sent to ${draft.phone}.`}>
      <View className="gap-5">
        <OtpInput
          onChange={setCode}
          onComplete={(value) => void submitVerify(value)}
          disabled={submitting}
          autoFocus
        />

        {error ? <AuthError message={error} testID="verify-error" /> : null}

        <AuthButton
          label="Verify"
          onPress={() => void submitVerify(code)}
          loading={submitting}
          disabled={code.length !== 6}
          testID="verify-submit"
        />

        <View className="flex-row justify-center items-center gap-1 pt-1">
          {secondsLeft > 0 ? (
            <Text className="font-body text-sm text-text-muted" testID="resend-cooldown">
              Resend code in <Mono className="text-sm text-text-secondary">{secondsLeft}s</Mono>
            </Text>
          ) : (
            <AuthButton
              label={resending ? "Sending…" : "Resend code"}
              onPress={handleResend}
              loading={resending}
              variant="ghost"
              testID="resend-button"
            />
          )}
        </View>
      </View>
    </AuthShell>
  );
}
