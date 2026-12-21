import { Stack } from "expo-router";

/** Auth stack — phone/password login, register, and OTP verify. */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
