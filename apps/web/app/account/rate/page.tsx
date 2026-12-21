"use client";

import { useState } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import { ROUTES } from "@/lib/constants";
import { ArrowLeft, Star, Smartphone, Download, CheckCircle2, ShieldCheck, Loader2 } from "lucide-react";

export default function RateAppPage() {
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [feedback, setFeedback] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) return;

    setIsSubmitting(true);

    setTimeout(() => {
      setIsSubmitting(false);
      setIsSubmitted(true);
    }, 1200);
  };

  return (
    <PageShell>
      <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-4 space-y-6">
        <div className="max-w-md mx-auto space-y-6">
          
          {/* Header navigation bar */}
          <div className="flex items-center gap-3">
            <Link
              href={ROUTES.ACCOUNT}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <ArrowLeft size={16} />
            </Link>
            <div className="flex flex-col">
              <h1 className="text-base font-heading font-bold text-white leading-tight">Rate Our App</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Share your experience with Sportsbook Platform</span>
            </div>
          </div>

          {/* ── Visual App Downloader section ── */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#F26522]/10 border border-[#F26522]/20 flex items-center justify-center text-[#F26522] shrink-0">
                <Smartphone size={20} />
              </div>
              <div className="space-y-1">
                <span className="block text-sm font-heading font-bold text-white leading-snug">Get the Sportsbook Platform Mobile App</span>
                <p className="text-[10px] text-slate-400 leading-normal">
                  Enjoy faster loading times, live match notifications, and secure bio-login. Available now for Android devices.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              {/* Android Download Badge */}
              <a
                href="#download-apk"
                className="py-3 px-4 rounded-xl bg-[#F26522] hover:bg-[#D4561C] active:scale-[0.98] transition-all text-white font-bold text-[10px] text-center flex items-center justify-center gap-2 shadow-sm shadow-[#F26522]/15"
              >
                <Download size={12} /> Android APK
              </a>
              {/* iOS Web App PWA */}
              <a
                href="#install-pwa"
                className="py-3 px-4 rounded-xl border border-white/10 hover:bg-white/5 active:scale-[0.98] transition-all text-slate-300 font-semibold text-[10px] text-center flex items-center justify-center gap-2"
              >
                <ShieldCheck size={12} /> iOS Web App
              </a>
            </div>
          </div>

          {/* ── Interactive Rating Card ── */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg">
            {isSubmitted ? (
              <div className="text-center py-6 space-y-4 animate-fade-in">
                <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto text-emerald-400">
                  <CheckCircle2 size={32} />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-heading font-bold text-sm text-white">Review Submitted</h3>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto leading-relaxed">
                    Thank you for rating Sportsbook Platform! Your feedback has been saved and will help us make the platform even better.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsSubmitted(false);
                    setRating(0);
                    setFeedback("");
                  }}
                  className="py-2 px-5 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold text-xs transition-all mt-2"
                >
                  Write Another Review
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReview} className="space-y-5">
                <div className="text-center space-y-2">
                  <h2 className="text-xs font-heading font-bold text-white uppercase tracking-wider">
                    Rate Your Experience
                  </h2>
                  <p className="text-[10px] text-slate-400">
                    How would you rate our M-Pesa banking speed, casino gameplay, and sports bet odds?
                  </p>
                </div>

                {/* Star rating selector */}
                <div className="flex items-center justify-center gap-3.5 py-1">
                  {[1, 2, 3, 4, 5].map((starNum) => {
                    const isActive = starNum <= (hoverRating || rating);
                    return (
                      <button
                        key={starNum}
                        type="button"
                        onClick={() => setRating(starNum)}
                        onMouseEnter={() => setHoverRating(starNum)}
                        onMouseLeave={() => setHoverRating(0)}
                        className="p-1 hover:scale-110 active:scale-95 transition-all text-slate-600 focus:outline-none"
                      >
                        <Star
                          size={32}
                          className={`transition-colors ${
                            isActive
                              ? "fill-[#F26522] text-[#F26522]"
                              : "fill-transparent text-slate-700"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Text area */}
                <div className="space-y-1.5">
                  <label htmlFor="feedback" className="block text-[11px] font-semibold text-slate-300">
                    Tell us more (Optional)
                  </label>
                  <textarea
                    id="feedback"
                    rows={4}
                    placeholder="What did you like? What can we improve? (e.g. M-Pesa deposit speed was excellent)"
                    className="input-field py-2.5 text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0 resize-none"
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                  />
                </div>

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={rating === 0 || isSubmitting}
                  className="w-full py-3.5 rounded-xl bg-[#F26522] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Submitting review...
                    </>
                  ) : (
                    "Submit Feedback Review"
                  )}
                </button>
              </form>
            )}
          </div>

        </div>
      </div>
    </PageShell>
  );
}
