"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/constants";
import { api, ApiClientError } from "@/lib/api";
import { Eye, EyeOff } from "lucide-react";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [welcome, setWelcome] = useState(false);

  // Hook to handle resend OTP countdown timer
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (countdown > 0) {
      timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [countdown]);

  // Hook to check search parameters for prefilled phone and welcome state on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const phoneParam = params.get("phone") || "";
    const welcomeParam = params.get("welcome") === "true";

    if (phoneParam) {
      const cleanDigits = phoneParam.replace(/\D/g, "");
      // Format number for display (stripping +254 prefix for display in input if prefix is statically rendered)
      let displayPhone = cleanDigits;
      if (cleanDigits.startsWith("254")) {
        displayPhone = cleanDigits.substring(3);
      }
      setPhone(displayPhone);
      setWelcome(welcomeParam);

      // Auto-trigger OTP send
      setIsSendingOtp(true);
      const formattedPhone = phoneParam.startsWith("+") ? phoneParam : "+" + phoneParam;
      api.post<{ success: boolean; debugCode?: string }>("/auth/password/forgot", {
        phone: formattedPhone,
      }).then((response) => {
        if (response.success) {
          setOtpSent(true);
          setCountdown(30); // 30 seconds cooldown
          if (response.debugCode) {
            console.log(`[Forgot Password OTP Debug]: ${response.debugCode}`);
          }
        }
      }).catch((err) => {
        if (err instanceof ApiClientError) {
          setError(err.message);
        } else {
          setError("Failed to send verification code. Please try again.");
        }
      }).finally(() => {
        setIsSendingOtp(false);
      });
    }
  }, []);

  // Helper to format/validate phone number
  function cleanPhone(raw: string): string {
    const digits = raw.replace(/\D/g, "");
    if (digits.startsWith("0")) {
      return "254" + digits.substring(1);
    }
    if (!digits.startsWith("254")) {
      return "254" + digits;
    }
    return digits;
  }

  async function handleSendOtp() {
    setError(null);
    const digits = phone.replace(/\D/g, "");
    if (!digits || digits.length < 9) {
      setError("Please enter a valid phone number");
      return;
    }
    
    setIsSendingOtp(true);
    const formattedPhone = "+" + cleanPhone(phone);
    try {
      const response = await api.post<{ success: boolean; debugCode?: string }>("/auth/password/forgot", {
        phone: formattedPhone,
      });

      if (response.success) {
        setOtpSent(true);
        setCountdown(30); // 30 seconds cooldown before next resend
        if (response.debugCode) {
          console.log(`[Forgot Password OTP Debug]: ${response.debugCode}`);
        }
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Failed to send code. Please ensure your number is registered.");
      }
    } finally {
      setIsSendingOtp(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!otpCode || otpCode.length !== 6) {
      setError("Please enter the 6-digit verification code");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const formattedPhone = "+" + cleanPhone(phone);
    try {
      const response = await api.post<{
        success: boolean;
        message: string;
      }>("/auth/password/reset", {
        phone: formattedPhone,
        otpCode,
        newPassword,
      });

      if (response.success) {
        setSuccessMessage(
          welcome 
            ? "Your account has been successfully activated! You can now log in." 
            : "Password reset successfully! You can now log in."
        );
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Failed to reset password. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh bg-page flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex justify-center mb-8">
          <Link href={ROUTES.HOME}>
            <Image
              src="/assets/logo.jpeg"
              alt="Sportsbook Platform"
              width={140}
              height={36}
              className="h-8 w-auto object-contain rounded"
              priority
            />
          </Link>
        </div>

        <div className="card p-6 sm:p-8">
          <h1 className="text-lg font-heading font-semibold text-text mb-6">
            {welcome ? "Activate Account" : "Reset Password"}
          </h1>

          {welcome && !successMessage && (
            <p className="rounded-xl border border-primary-light/20 bg-primary/5 px-3.5 py-2.5 text-[12px] text-text-secondary leading-relaxed mb-5">
              Welcome to the new Sportsbook Platform! Since this is your first time here, please verify your number and set up a password for your account to get started.
            </p>
          )}

          {successMessage ? (
            <div className="space-y-4">
              <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                {successMessage}
              </p>
              <Link
                href={`${ROUTES.LOGIN}?identifier=${encodeURIComponent("+" + cleanPhone(phone))}`}
                className="btn-primary block text-center w-full py-3 mt-2"
              >
                Go to Log In
              </Link>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="reset-phone" className="block text-[13px] text-text-secondary mb-1.5">
                  Phone Number
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-text-muted font-medium">
                      +254
                    </span>
                    <input
                      id="reset-phone"
                      type="tel"
                      placeholder="712 345 678"
                      className="input-field pl-12"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                      disabled={isSendingOtp}
                      required
                    />
                  </div>
                  {!otpSent && (
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      disabled={isSendingOtp}
                      className="btn-secondary px-4 text-xs font-semibold whitespace-nowrap"
                    >
                      {isSendingOtp ? "Sending..." : "Send Code"}
                    </button>
                  )}
                </div>
              </div>

              {otpSent && (
                <>
                  <div>
                    <label htmlFor="reset-otp" className="block text-[13px] text-text-secondary mb-1.5">
                      Verification Code
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="reset-otp"
                        type="text"
                        maxLength={6}
                        placeholder="123456"
                        className="input-field tracking-widest text-center font-semibold"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                        required
                      />
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        disabled={isSendingOtp || countdown > 0}
                        className="btn-secondary px-4 text-xs font-semibold whitespace-nowrap min-w-[110px]"
                      >
                        {isSendingOtp ? "Sending..." : countdown > 0 ? `Resend (${countdown}s)` : "Resend Code"}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reset-pw" className="block text-[13px] text-text-secondary mb-1.5">
                      {welcome ? "Choose Password" : "New Password"}
                    </label>
                    <div className="relative">
                      <input
                        id="reset-pw"
                        type={showPassword ? "text" : "password"}
                        placeholder="••••••••"
                        className="input-field pr-10"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text transition-colors flex items-center justify-center"
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              )}

              {otpSent && (
                <button
                  type="submit"
                  className="btn-primary w-full py-3 mt-2"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Submitting..." : welcome ? "Activate Account" : "Reset Password"}
                </button>
              )}
            </form>
          )}

          <p className="text-center text-[13px] text-text-muted mt-6">
            Remember your password?{" "}
            <Link
              href={ROUTES.LOGIN}
              className="text-primary font-medium hover:text-primary-light transition-colors"
            >
              Log In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
