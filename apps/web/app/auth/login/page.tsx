"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/constants";
import { api, ApiClientError } from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import type { AuthUser } from "@repo/shared";
import { Eye, EyeOff } from "lucide-react";


export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);


  // Pre-fill identifier when arriving from the registration confirmation screen.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pre = params.get("identifier");
    if (pre) setIdentifier(decodeURIComponent(pre));
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      const response = await api.post<{
        success: true;
        user: AuthUser;
      }>("/auth/login", {
        identifier,
        password,
      });

      if (!response.success) {
        throw new Error("Login failed");
      }

      // Clear any stale admin session cookie
      document.cookie = "sportsbook_platform_admin_session=; path=/; max-age=0";

      // The session is established via HttpOnly cookies set on the response;
      // we only cache the user for display.
      useAuthStore.getState().login(response.user);
      router.push(ROUTES.HOME);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "LEGACY_USER_SETUP") {
          router.push(`${ROUTES.FORGOT_PASSWORD}?phone=${encodeURIComponent(identifier)}&welcome=true`);
          return;
        }
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Login failed. Please try again.");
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
            />
          </Link>
        </div>

        <div className="card p-6 sm:p-8">
          <h1 className="text-lg font-heading font-semibold text-text mb-6">Log In</h1>

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="login-id" className="block text-[13px] text-text-secondary mb-1.5">
                Phone or Email
              </label>
              <input
                id="login-id"
                type="text"
                placeholder="+254 7XX XXX XXX"
                className="input-field"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-pw" className="block text-[13px] text-text-secondary">
                  Password
                </label>
                <Link href={ROUTES.FORGOT_PASSWORD} className="text-[11px] text-primary hover:text-primary-light transition-colors">
                  Forgot?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-pw"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  className="input-field pr-10"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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

            {error && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="btn-primary w-full py-3 mt-2"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Logging in..." : "Log In"}
            </button>
          </form>

          <p className="text-center text-[13px] text-text-muted mt-6">
            No account?{" "}
            <Link
              href={ROUTES.REGISTER}
              className="text-primary font-medium hover:text-primary-light transition-colors"
            >
              Sign Up
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
