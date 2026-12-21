"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth.store";
import { ROUTES } from "@/lib/constants";
import PageShell from "@/components/layout/PageShell";
import { 
  ArrowLeft, 
  Settings, 
  User, 
  ShieldCheck, 
  Mail, 
  Phone, 
  Globe, 
  DollarSign,
  CheckCircle2,
  Lock
} from "lucide-react";

export default function SettingsPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading: authLoading, syncProfile } = useAuthStore();

  // Profile Form Mock States
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("Kenya");
  const [currency, setCurrency] = useState("KES");

  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Sync details on load
  useEffect(() => {
    if (isAuthenticated) {
      syncProfile().catch(() => {});
    }
  }, [isAuthenticated, syncProfile]);

  // Prefill states when user profile details load
  useEffect(() => {
    if (user) {
      setFirstName(user.profile?.firstName ?? "");
      setLastName(user.profile?.lastName ?? "");
      setEmail(user.email ?? "");
      setCountry(user.profile?.country ?? "Kenya");
      setCurrency(user.profile?.currency ?? "KES");
    }
  }, [user]);

  const handleMockSave = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSuccessMsg(null);

    // Simulate saving delay
    setTimeout(() => {
      setIsSaving(false);
      setSuccessMsg("Profile settings updated successfully.");
      // Auto-hide alert after 3s
      setTimeout(() => setSuccessMsg(null), 3000);
    }, 800);
  };

  // Loading state
  if (authLoading) {
    return (
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#080F1D] text-white">
          <div className="w-10 h-10 rounded-full border-2 border-[#F26522] border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-slate-400">Loading profile settings...</p>
        </div>
      </PageShell>
    );
  }

  // Auth gate
  if (!isAuthenticated) {
    return (
      <PageShell>
        <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] py-12 px-4 flex items-center justify-center">
          <div className="w-full max-w-md bg-[#0D1622] rounded-2xl border border-white/5 p-6 shadow-xl text-center">
            <div className="w-16 h-16 rounded-full bg-[#F26522]/10 border border-[#F26522]/20 flex items-center justify-center mx-auto mb-6">
              <span className="text-3xl">🔒</span>
            </div>
            <h1 className="text-xl font-heading font-bold text-white mb-2">
              Authentication Required
            </h1>
            <p className="text-xs text-slate-400 max-w-xs mx-auto mb-8 leading-relaxed">
              Log in to your Sportsbook Platform account to view and update your settings.
            </p>
            <div className="flex flex-col gap-3">
              <Link 
                href={ROUTES.LOGIN} 
                className="w-full py-3 rounded-full font-semibold text-xs text-white bg-[#0255F8] hover:bg-[#0244D4] transition-all flex items-center justify-center shadow-sm"
              >
                Log In
              </Link>
              <Link 
                href={ROUTES.REGISTER} 
                className="w-full py-3 rounded-xl font-semibold text-xs text-white border border-white/10 hover:bg-white/5 transition-all flex items-center justify-center"
              >
                Create Account
              </Link>
            </div>
          </div>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      {/* Outer wrapper overriding layout background to custom dark navy #080F1D */}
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
              <h1 className="text-base font-heading font-bold text-white leading-tight">Settings</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Manage your user profile</span>
            </div>
          </div>

          {/* ── Success Alert ── */}
          {successMsg && (
            <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-950/20 text-emerald-400 text-xs font-semibold leading-relaxed flex items-center gap-2 animate-fade-in">
              <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* ── Account Status Widget (Deep navy card #0D1622) ── */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg space-y-4">
            <h2 className="text-xs font-heading font-bold text-white border-b border-white/5 pb-2">
              Verification & Account Health
            </h2>
            
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400">Account ID</span>
              <span className="text-xs font-mono text-slate-500">{user?.id.slice(0, 16)}...</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400">KYC Verification Status</span>
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                user?.verificationStatus === "VERIFIED" 
                  ? "bg-emerald-500/20 border-emerald-500/30 text-emerald-400"
                  : user?.verificationStatus === "PENDING"
                  ? "bg-amber-500/20 border-amber-500/30 text-amber-400"
                  : "bg-red-500/20 border-red-500/30 text-red-400"
              }`}>
                {user?.verificationStatus ?? "NOT_STARTED"}
              </span>
            </div>
            
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400">Member Level</span>
              <span className="text-xs font-bold text-[#F26522] uppercase tracking-wider">STANDARD PLAYER</span>
            </div>
          </div>

          {/* ── Profile Editing Form ── */}
          <form onSubmit={handleMockSave} className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg space-y-4">
            <h2 className="text-xs font-heading font-bold text-white border-b border-white/5 pb-2">
              Profile Information
            </h2>

            {/* Phone Number (Read Only) */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center justify-between">
                <span>Mobile Phone Number (Registered)</span>
                <span className="text-[9px] text-slate-500 flex items-center gap-0.5 uppercase font-bold"><Lock size={8} /> locked</span>
              </label>
              <div className="relative">
                <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input 
                  type="text"
                  disabled
                  className="input-field pl-10 font-mono text-xs bg-[#0A101A] border-white/5 text-slate-500 cursor-not-allowed"
                  value={user?.phone ?? ""}
                />
              </div>
            </div>

            {/* First Name & Last Name (Grid) */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="first-name" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                  First Name
                </label>
                <div className="relative">
                  <User size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input 
                    id="first-name"
                    type="text"
                    placeholder="John"
                    className="input-field pl-10 text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="last-name" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                  Last Name
                </label>
                <div className="relative">
                  <User size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input 
                    id="last-name"
                    type="text"
                    placeholder="Doe"
                    className="input-field pl-10 text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Email Address */}
            <div>
              <label htmlFor="email" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  id="email"
                  type="email"
                  placeholder="john.doe@example.com"
                  className="input-field pl-10 text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            {/* Country & Currency (Grid) */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="country" className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                  Country
                </label>
                <div className="relative">
                  <Globe size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input 
                    id="country"
                    type="text"
                    disabled
                    className="input-field pl-10 text-xs bg-[#0A101A] border-white/5 text-slate-500 cursor-not-allowed"
                    value={country}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="currency" className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                  Currency
                </label>
                <div className="relative">
                  <DollarSign size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input 
                    id="currency"
                    type="text"
                    disabled
                    className="input-field pl-10 text-xs bg-[#0A101A] border-white/5 text-slate-500 cursor-not-allowed"
                    value={currency}
                  />
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <button 
              type="submit"
              disabled={isSaving}
              className="w-full py-3 rounded-xl bg-[#F26522] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-xs flex items-center justify-center gap-1.5 mt-2"
            >
              {isSaving ? "Saving Changes..." : "Save Changes"}
            </button>
          </form>

        </div>
      </div>
    </PageShell>
  );
}
