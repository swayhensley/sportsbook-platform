import { useState } from "react";
import { View } from "react-native";
import type { AuthTokens, AuthUser } from "@repo/shared";
import { apiClient } from "../../lib/api-client";
import { useSession } from "../../lib/session";
import { mapLoginError } from "../../lib/auth-errors";
import { AuthShell } from "../../components/auth/AuthShell";
import { AuthField } from "../../components/auth/AuthField";
import { AuthButton } from "../../components/auth/AuthButton";
import { AuthError } from "../../components/auth/AuthError";
import { AuthFooterLink } from "../../components/auth/AuthFooterLink";

type LoginResponse = { success: true; tokens: AuthTokens; user: AuthUser };

export default function LoginScreen() {
  const { signIn } = useSession();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Both fields are required by the login contract. Blocking an empty submit
  // client-side is not just politeness: an empty field fails the server's Zod
  // validation with the SAME 400 VALIDATION_ERROR that a bad password returns, and
  // mapLoginError deliberately reads that code as "wrong phone/email or password".
  // Letting an empty form through would therefore accuse the user of the wrong
  // mistake. Keep this guard if that mapping ever changes.
  const complete = identifier.trim().length > 0 && password.length > 0;

  async function handleSubmit(): Promise<void> {
    if (submitting || !complete) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.post<LoginResponse>("/auth/login", {
        identifier: identifier.trim(),
        password,
      });
      // The redirect to the tabs is handled by the root effect; a bet slip held
      // for auth re-opens itself there (lib/betslip pendingAuth).
      await signIn(res.tokens, res.user);
    } catch (err) {
      setError(mapLoginError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Log in"
      subtitle="Welcome back to Sportsbook Platform."
      footer={
        <AuthFooterLink
          prompt="New to Sportsbook Platform?"
          label="Create an account"
          href="/(auth)/register"
          testID="login-to-register"
        />
      }
    >
      <View className="gap-4">
        {/* "Phone or email" is accurate: the API resolves the identifier either
            way (auth.service → findUserByIdentifier branches on "@"). */}
        <AuthField
          label="Phone or email"
          mono
          placeholder="+254 7XX XXX XXX"
          autoCapitalize="none"
          autoComplete="username"
          keyboardType="default"
          value={identifier}
          onChangeText={setIdentifier}
          testID="login-identifier"
        />
        <AuthField
          label="Password"
          placeholder="Your password"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="password"
          value={password}
          onChangeText={setPassword}
          testID="login-password"
        />

        {error ? <AuthError message={error} testID="login-error" /> : null}

        <AuthButton
          label="Log in"
          onPress={handleSubmit}
          loading={submitting}
          disabled={!complete}
          testID="login-submit"
        />
      </View>
    </AuthShell>
  );
}
