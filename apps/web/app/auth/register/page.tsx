"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/constants";
import { api, ApiClientError } from "@/lib/api";
import type { AuthUser } from "@repo/shared";
import { Eye, EyeOff } from "lucide-react";


type FieldErrors = {
  phone?: string;
  email?: string;
  password?: string;
  dateOfBirth?: string;
  age?: string;
  otpCode?: string;
};

// UX pre-check only — the server enforces the authoritative 18+ gate against the
// self-declared DOB (REGISTRATION_MIN_AGE_YEARS). 18 is Kenya's legal age (BCLB).
const MIN_AGE_YEARS = 18;

function validateDateOfBirth(raw: string): string | undefined {
  if (!raw) return "Date of birth is required";
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return "Enter a valid date of birth";
  if (parsed.getTime() > Date.now()) return "Date of birth cannot be in the future";
  const now = new Date();
  let age = now.getUTCFullYear() - parsed.getUTCFullYear();
  const monthDelta = now.getUTCMonth() - parsed.getUTCMonth();
  if (monthDelta < 0 || (monthDelta === 0 && now.getUTCDate() < parsed.getUTCDate())) age -= 1;
  if (age < MIN_AGE_YEARS) return `You must be at least ${MIN_AGE_YEARS} years old to register`;
}

function validatePhone(raw: string): string | undefined {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "Phone number is required";
  if (digits.length !== 9) return "Must be 9 digits after +254 (e.g. 712 345 678)";
  if (!/^[17]/.test(digits)) return "Must start with 7 (Safaricom/Airtel) or 1 (Airtel)";
}

function validateEmail(raw: string): string | undefined {
  if (!raw) return undefined; // optional field
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return "Enter a valid email address";
}

function validatePassword(raw: string): string | undefined {
  if (raw.length < 8) return "Password must be at least 8 characters";
  if (!/\d/.test(raw)) return "Password must contain at least one number";
}

function validateOtp(raw: string): string | undefined {
  if (!raw) return "Verification code is required";
  if (!/^\d{6}$/.test(raw)) return "Enter the 6-digit code";
}

export default function RegisterPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [ageChecked, setAgeChecked] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);


  const fieldErrors: FieldErrors = {
    phone: touched.phone ? validatePhone(phone) : undefined,
    email: touched.email ? validateEmail(email) : undefined,
    password: touched.password ? validatePassword(password) : undefined,
    dateOfBirth: touched.dateOfBirth ? validateDateOfBirth(dateOfBirth) : undefined,
    age: touched.age && !ageChecked ? "You must be 18+ and agree to the terms" : undefined,
    otpCode: touched.otpCode ? validateOtp(otpCode) : undefined,
  };

  const touch = (field: string) => setTouched((prev) => ({ ...prev, [field]: true }));

  function formattedPhone(): string {
    let cleanPhone = phone.replace(/\D/g, "");
    if (cleanPhone.startsWith("0")) {
      cleanPhone = "254" + cleanPhone.substring(1);
    } else if (!cleanPhone.startsWith("254")) {
      cleanPhone = "254" + cleanPhone;
    }
    return "+" + cleanPhone;
  }

  async function handleSendOtp() {
    setTouched((prev) => ({ ...prev, phone: true }));
    const phoneErr = validatePhone(phone);
    if (phoneErr) return;

    setIsSendingOtp(true);
    setServerError(null);
    try {
      await api.post<{ success: true; expiresIn: number }>("/auth/otp/send", { phone: formattedPhone() });
      setOtpSent(true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Could not send verification code.");
    } finally {
      setIsSendingOtp(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Force-touch all fields to surface inline errors
    setTouched({ phone: true, email: true, password: true, dateOfBirth: true, age: true, otpCode: true });

    const phoneErr = validatePhone(phone);
    const emailErr = validateEmail(email);
    const passwordErr = validatePassword(password);
    const dobErr = validateDateOfBirth(dateOfBirth);
    const otpErr = validateOtp(otpCode);
    if (phoneErr || emailErr || passwordErr || dobErr || otpErr || !ageChecked) return;

    setIsSubmitting(true);
    setServerError(null);

    try {
      await api.post<{ success: true; user: AuthUser }>("/auth/register", {
        phone,
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        email: email.trim() || undefined,
        password,
        dateOfBirth,
        otpCode,
      });

      // Registration succeeded — do NOT log the user in.
      // Redirect to confirmation page with identifier pre-filled for login.
      const identifier = email.trim() || `0${phone.replace(/\D/g, "")}`;
      const normalizedPhone = formattedPhone();
      router.push(`${ROUTES.REGISTER_CONFIRMED}?identifier=${encodeURIComponent(identifier)}&phone=${encodeURIComponent(normalizedPhone)}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError(err instanceof Error ? err.message : "Registration failed. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh bg-page flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8">
          <Link href={ROUTES.HOME}>
            <Image
              src="/assets/logo.jpeg"
              alt="Sportsbook Platform"
              width={140}
              height={36}
              className="h-8 w-auto object-contain rounded"
            />
          </Link>
        </div>

        <div className="card p-6 sm:p-8">
          <h1 className="text-lg font-heading font-semibold text-text mb-6">Create Account</h1>

          <form className="space-y-4" onSubmit={handleSubmit} noValidate>
            {/* Phone */}
            <div>
              <label htmlFor="reg-phone" className="block text-[13px] text-text-secondary mb-1.5">
                Phone Number <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-2">
                <div className="flex items-center px-3 rounded-[var(--radius-lg)] bg-card border border-border text-[13px] text-text-muted whitespace-nowrap">
                  🇰🇪 +254
                </div>
                <input
                  id="reg-phone"
                  type="tel"
                  placeholder="712 345 678"
                  className={`input-field flex-1 ${fieldErrors.phone ? "border-red-400 focus:border-red-400 focus:shadow-none" : ""}`}
                  autoComplete="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onBlur={() => touch("phone")}
                />
              </div>
              {fieldErrors.phone && (
                <p className="mt-1 text-[12px] text-red-600">{fieldErrors.phone}</p>
              )}
            </div>

            {/* Name (optional) */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-first-name" className="block text-[13px] text-text-secondary mb-1.5">
                  First Name
                </label>
                <input
                  id="reg-first-name"
                  type="text"
                  placeholder="First name"
                  className="input-field"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="reg-last-name" className="block text-[13px] text-text-secondary mb-1.5">
                  Last Name
                </label>
                <input
                  id="reg-last-name"
                  type="text"
                  placeholder="Last name"
                  className="input-field"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
            </div>

            {/* Email (optional) */}
            <div>
              <label htmlFor="reg-email" className="block text-[13px] text-text-secondary mb-1.5">
                Email <span className="text-text-disabled">(optional)</span>
              </label>
              <input
                id="reg-email"
                type="email"
                placeholder="you@example.com"
                className={`input-field ${fieldErrors.email ? "border-red-400 focus:border-red-400 focus:shadow-none" : ""}`}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => touch("email")}
              />
              {fieldErrors.email && (
                <p className="mt-1 text-[12px] text-red-600">{fieldErrors.email}</p>
              )}
            </div>

            {/* Date of birth (18+ gate) */}
            <div>
              <label htmlFor="reg-dob" className="block text-[13px] text-text-secondary mb-1.5">
                Date of Birth <span className="text-red-500">*</span>
              </label>
              <input
                id="reg-dob"
                type="date"
                className={`input-field ${fieldErrors.dateOfBirth ? "border-red-400 focus:border-red-400 focus:shadow-none" : ""}`}
                autoComplete="bday"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                onBlur={() => touch("dateOfBirth")}
              />
              {fieldErrors.dateOfBirth && (
                <p className="mt-1 text-[12px] text-red-600">{fieldErrors.dateOfBirth}</p>
              )}
            </div>

            {/* Password */}
            <div>
              <label htmlFor="reg-pw" className="block text-[13px] text-text-secondary mb-1.5">
                Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="reg-pw"
                  type={showPassword ? "text" : "password"}
                  placeholder="8+ characters, 1 number"
                  className={`input-field pr-10 ${fieldErrors.password ? "border-red-400 focus:border-red-400 focus:shadow-none" : ""}`}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => touch("password")}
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
              {fieldErrors.password && (
                <p className="mt-1 text-[12px] text-red-600">{fieldErrors.password}</p>
              )}
            </div>

            {/* OTP */}
            <div>
              <label htmlFor="reg-otp" className="block text-[13px] text-text-secondary mb-1.5">
                Verification Code <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="reg-otp"
                  type="text"
                  placeholder="6-digit code"
                  className={`input-field flex-1 ${fieldErrors.otpCode ? "border-red-400 focus:border-red-400 focus:shadow-none" : ""}`}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  onBlur={() => touch("otpCode")}
                />
                <button
                  type="button"
                  className="btn-secondary px-3 text-[13px] whitespace-nowrap"
                  onClick={handleSendOtp}
                  disabled={isSendingOtp}
                >
                  {isSendingOtp ? "Sending..." : otpSent ? "Resend" : "Send Code"}
                </button>
              </div>
              {fieldErrors.otpCode ? (
                <p className="mt-1 text-[12px] text-red-600">{fieldErrors.otpCode}</p>
              ) : otpSent ? (
                <p className="mt-1 text-[12px] text-text-muted">Code sent to {formattedPhone()}</p>
              ) : null}
            </div>
            {/* Age + terms */}
            <div>
              <div className="flex items-start gap-3 pt-1">
                <input
                  id="reg-age"
                  type="checkbox"
                  className="mt-0.5 w-4 h-4 rounded accent-primary shrink-0"
                  checked={ageChecked}
                  onChange={(e) => {
                    setAgeChecked(e.target.checked);
                    touch("age");
                  }}
                />
                <label htmlFor="reg-age" className="text-[12px] text-text-muted leading-relaxed">
                  I am 18+ and agree to the{" "}
                  <a href="/terms" className="text-primary hover:underline">Terms</a> and{" "}
                  <a href="/privacy" className="text-primary hover:underline">Privacy Policy</a>
                </label>
              </div>
              {fieldErrors.age && (
                <p className="mt-1 text-[12px] text-red-600">{fieldErrors.age}</p>
              )}
            </div>

            {/* Server error */}
            {serverError && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {serverError}
              </p>
            )}

            <button
              type="submit"
              className="btn-primary w-full py-3 mt-2"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Creating account..." : "Create Account"}
            </button>
          </form>

          {/* Welcome bonus */}
          <div className="mt-5 p-3 rounded-xl border border-border-subtle text-center">
            <p className="text-[13px] text-gold font-medium">
              Welcome Bonus: Up to KES 10,000
            </p>
          </div>

          <p className="text-center text-[13px] text-text-muted mt-5">
            Have an account?{" "}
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

