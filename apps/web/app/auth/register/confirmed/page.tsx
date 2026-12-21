"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ROUTES } from "@/lib/constants";

export default function RegisterConfirmedPage() {
  const [loginHref, setLoginHref] = useState<string>(ROUTES.LOGIN);

  useEffect(() => {
    // Read identifier from query string client-side to avoid SSR/hydration mismatch.
    const params = new URLSearchParams(window.location.search);
    const identifier = params.get("identifier");
    if (identifier) {
      setLoginHref(`${ROUTES.LOGIN}?identifier=${encodeURIComponent(identifier)}`);
    }
  }, []);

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

        <div className="card p-6 sm:p-8 text-center animate-fade-in">
          {/* Success icon */}
          <div
            className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full scale-in-center"
            style={{ background: "rgba(16, 185, 129, 0.15)" }}
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#10b981"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>

          <h1 className="text-xl font-heading font-bold text-text mb-2">
            Account Created!
          </h1>
          <p className="text-sm text-text-secondary mb-6 leading-relaxed">
            Your Sportsbook Platform account is ready and verified. We sent a welcome message to your registered phone. Log in with your password to start betting.
          </p>

          <Link href={loginHref} className="btn-primary block w-full py-3 font-semibold shadow-lg shadow-primary-muted/20">
            Log In Now
          </Link>

          <p className="text-[12px] text-text-muted mt-4">
            Your login details will be pre-filled.
          </p>
        </div>

        <p className="text-center text-[13px] text-text-muted mt-5">
          Wrong account?{" "}
          <Link href={ROUTES.REGISTER} className="text-primary font-medium hover:text-primary-light transition-colors">
            Register again
          </Link>
        </p>
      </div>
    </div>
  );
}


