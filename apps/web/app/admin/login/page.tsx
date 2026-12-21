"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ADMIN_ROUTES } from "@/lib/constants";
import { api, ApiClientError } from "@/lib/api";
import type { AuthUser } from "@repo/shared";

function AdminLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await api.post<{
        success: boolean;
        user: AuthUser;
      }>("/auth/login", { identifier: email, password });

      if (result.user.role !== "ADMIN") {
        setError("Not authorised. This login is for platform admins only.");
        return;
      }

      // The access/refresh JWTs are set as HttpOnly cookies by the API response;
      // API auth rides those. We only cache the user + a role marker cookie that
      // the Edge middleware reads to gate /admin/** (no JWT exposed to JS).
      localStorage.setItem("sportsbook_platform_user_role", result.user.role);
      localStorage.setItem("sportsbook_platform_user", JSON.stringify(result.user));

      // Write a cookie so Edge middleware can gate /admin/** without JS
      document.cookie = `sportsbook_platform_admin_session=ADMIN; path=/; SameSite=Strict; max-age=${7 * 24 * 60 * 60}`;

      const from = searchParams.get("from");
      router.push(from && from.startsWith("/admin") ? from : ADMIN_ROUTES.DASHBOARD);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-950 text-white">
      <div className="grid min-h-dvh lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative flex items-end overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(79,70,229,0.28),transparent_45%),linear-gradient(135deg,#0f172a_0%,#111827_60%,#030712_100%)] px-6 py-10 sm:px-10 lg:px-14">
          <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(255,255,255,0.05),transparent_30%,transparent_70%,rgba(255,255,255,0.03))]" />
          <div className="relative max-w-xl">
            <div className="mb-8">
              <Image src="/assets/logo.png" alt="Sportsbook Platform" width={160} height={48} className="h-12 w-auto" />
            </div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-indigo-300">Admin access</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl text-white">
              Command center for users, cashflow, risk, and reporting.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-slate-300">
              Sign in to review the operations dashboard, inspect wallet movement, and keep the platform healthy.
            </p>
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {[
                ["Live tables", "Users, wallets, ledger"],
                ["Filters", "Search by status and date"],
                ["Charts", "Daily and monthly trends"],
              ].map(([title, copy]) => (
                <div key={title} className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                  <p className="font-semibold">{title}</p>
                  <p className="mt-1 text-sm text-slate-300">{copy}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="flex items-center justify-center bg-slate-50 px-6 py-10 text-slate-900">
          <form
            className="w-full max-w-md rounded-[28px] border border-slate-200 bg-white p-8 shadow-[0_20px_50px_rgba(15,23,42,0.08)]"
            onSubmit={handleSubmit}
          >
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400">Welcome back</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">Admin login</h2>
              <p className="mt-2 text-sm text-slate-500">Use your admin email and password to enter the dashboard.</p>
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="mt-8 space-y-4">
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-700">Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:bg-white"
                  placeholder="info@example.com"
                  autoComplete="email"
                  required
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-700">Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:bg-white"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-6 w-full rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? "Signing in…" : "Enter dashboard"}
            </button>

            <p className="mt-4 text-center text-sm text-slate-500">
              Player login is separate.{" "}
              <Link href="/" className="font-semibold text-indigo-600">
                Go to site
              </Link>
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-dvh bg-slate-950 text-white flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    }>
      <AdminLoginContent />
    </Suspense>
  );
}
