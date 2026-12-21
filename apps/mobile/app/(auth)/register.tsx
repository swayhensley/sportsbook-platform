import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { RegisterRequestSchema } from "@repo/shared";
import { apiClient } from "../../lib/api-client";
import { mapAuthError } from "../../lib/auth-errors";
import { setRegistrationDraft } from "../../lib/pending-registration";
import { AuthShell } from "../../components/auth/AuthShell";
import { AuthField } from "../../components/auth/AuthField";
import { AuthButton } from "../../components/auth/AuthButton";
import { AuthError } from "../../components/auth/AuthError";
import { AuthFooterLink } from "../../components/auth/AuthFooterLink";

// Validate the pre-OTP draft with the SHARED schema (minus the code) — this
// reuses the canonical Kenyan phone normalization (07xx/01xx/+254 → +254XXXXXXXXX)
// and the 18+ DOB rules. Never reimplement normalization on the client.
const RegistrationDraftSchema = RegisterRequestSchema.omit({ otpCode: true });

export default function RegisterScreen() {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(): Promise<void> {
    if (submitting) return;
    setError(null);

    const parsed = RegistrationDraftSchema.safeParse({
      phone,
      password,
      dateOfBirth,
      ...(firstName.trim() ? { firstName: firstName.trim() } : {}),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your details.");
      return;
    }

    setSubmitting(true);
    try {
      // Send the verification code, then carry the draft (with the normalized
      // phone) to the OTP screen. register() itself consumes the code.
      await apiClient.post("/auth/otp/send", { phone: parsed.data.phone });
      setRegistrationDraft({
        phone: parsed.data.phone,
        password: parsed.data.password,
        dateOfBirth: parsed.data.dateOfBirth,
        ...(parsed.data.firstName ? { firstName: parsed.data.firstName } : {}),
      });
      router.push("/(auth)/verify");
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Create account"
      subtitle="Bet in minutes — 18+ only."
      footer={
        <AuthFooterLink
          prompt="Already have an account?"
          label="Log in"
          href="/(auth)/login"
          testID="register-to-login"
        />
      }
    >
      <View className="gap-4">
        <AuthField
          label="First name (optional)"
          placeholder="Jina"
          autoCapitalize="words"
          value={firstName}
          onChangeText={setFirstName}
          testID="register-firstName"
        />
        <AuthField
          label="Phone number"
          mono
          placeholder="07XX XXX XXX"
          keyboardType="phone-pad"
          autoComplete="tel"
          value={phone}
          onChangeText={setPhone}
          testID="register-phone"
        />
        <AuthField
          label="Date of birth"
          mono
          placeholder="YYYY-MM-DD"
          autoCapitalize="none"
          value={dateOfBirth}
          onChangeText={setDateOfBirth}
          testID="register-dob"
        />
        <AuthField
          label="Password"
          placeholder="At least 8 characters"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="password-new"
          value={password}
          onChangeText={setPassword}
          testID="register-password"
        />

        {error ? <AuthError message={error} testID="register-error" /> : null}

        <AuthButton
          label="Send code"
          onPress={handleSubmit}
          loading={submitting}
          testID="register-submit"
        />
      </View>
    </AuthShell>
  );
}
