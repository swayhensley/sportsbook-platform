"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth.store";
import { ROUTES } from "@/lib/constants";
import PageShell from "@/components/layout/PageShell";
import { ArrowLeft, User, Shield, Info, CheckCircle2, Loader2, Sparkles } from "lucide-react";

const AVATARS = [
  { id: "runner", emoji: "🏃", label: "Runner" },
  { id: "soccer", emoji: "⚽", label: "Striker" },
  { id: "basketball", emoji: "🏀", label: "Dunker" },
  { id: "trophy", emoji: "🏆", label: "Champion" },
  { id: "dice", emoji: "🎲", label: "High Roller" },
  { id: "fire", emoji: "🔥", label: "Hot Streak" },
  { id: "star", emoji: "⭐", label: "All Star" },
  { id: "lion", emoji: "🦁", label: "Pride" },
];

const SPORT_TAGS = [
  "Soccer",
  "Basketball",
  "Tennis",
  "Esports",
  "Virtuals",
  "Casino Slots",
  "Crash Games",
];

export default function SocialProfilePage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading: authLoading } = useAuthStore();

  // Local state initialized with defaults
  const [username, setUsername] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState("runner");
  const [bio, setBio] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [shareHistory, setShareHistory] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Load from localStorage on mount (for persistent demo experience)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("sportsbook_platform_social_profile");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setUsername(parsed.username || "");
          setSelectedAvatar(parsed.avatar || "runner");
          setBio(parsed.bio || "");
          setSelectedTags(parsed.tags || []);
          setShareHistory(parsed.shareHistory !== undefined ? parsed.shareHistory : true);
        } catch (e) {
          console.error("Failed to parse social profile", e);
        }
      } else if (user) {
        // Fallback default username
        const fallback = user.phone ? "player_" + user.phone.slice(-4) : "player_unda";
        setUsername(fallback);
      }
    }
  }, [user]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    // Validation
    const cleanUsername = username.trim().replace(/^@/, "");
    if (cleanUsername.length < 3) {
      setErrorMsg("Username must be at least 3 characters long.");
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
      setErrorMsg("Username can only contain letters, numbers, and underscores.");
      return;
    }

    setIsSaving(true);

    setTimeout(() => {
      setIsSaving(false);
      const profileData = {
        username: cleanUsername,
        avatar: selectedAvatar,
        bio: bio.trim(),
        tags: selectedTags,
        shareHistory
      };
      
      if (typeof window !== "undefined") {
        localStorage.setItem("sportsbook_platform_social_profile", JSON.stringify(profileData));
      }

      setSuccessMsg("Your UndaSocial profile has been created and updated successfully!");
      // Auto-hide alert after 3.5 seconds
      setTimeout(() => setSuccessMsg(null), 3500);
    }, 1000);
  };

  const currentAvatarEmoji = AVATARS.find((a) => a.id === selectedAvatar)?.emoji || "🏃";

  if (authLoading) {
    return (
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#080F1D] text-white">
          <div className="w-10 h-10 rounded-full border-2 border-[#F26522] border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-slate-400">Loading UndaSocial profile...</p>
        </div>
      </PageShell>
    );
  }

  if (!isAuthenticated) {
    return (
      <PageShell>
        <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] py-12 px-4 flex items-center justify-center">
          <div className="w-full max-w-md bg-[#0D1622] rounded-2xl border border-white/5 p-6 shadow-xl text-center">
            <div className="w-16 h-16 rounded-full bg-[#F26522]/10 border border-[#F26522]/20 flex items-center justify-center mx-auto mb-6">
              <span className="text-3xl">👥</span>
            </div>
            <h1 className="text-xl font-heading font-bold text-white mb-2">UndaSocial Community</h1>
            <p className="text-xs text-slate-400 max-w-xs mx-auto mb-8 leading-relaxed">
              Create your custom handle, showcase your winning slips, and follow top predictors on the UndaSocial feed.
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
              <h1 className="text-base font-heading font-bold text-white leading-tight">My UndaSocial</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Customize your public betting handle</span>
            </div>
          </div>

          {/* Banner Promo */}
          <div className="relative overflow-hidden bg-gradient-to-r from-[#F26522] to-[#D4561C] rounded-2xl border border-white/5 p-4 flex items-center justify-between shadow-md">
            <div className="space-y-0.5 relative z-10">
              <span className="block text-[8px] font-bold text-white/80 uppercase tracking-wider">Community Feature</span>
              <span className="block text-xs font-heading font-bold text-white">Share winning slips on Leaderboard</span>
            </div>
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-white border border-white/10">
              <Sparkles size={16} />
            </div>
          </div>

          {/* Success Alerts */}
          {successMsg && (
            <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-950/20 text-emerald-400 text-xs font-semibold leading-relaxed flex items-center gap-2 animate-fade-in">
              <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Error Alerts */}
          {errorMsg && (
            <div className="p-3.5 rounded-xl border border-red-500/20 bg-red-950/20 text-red-400 text-xs leading-relaxed flex items-center gap-2">
              <span className="text-sm font-bold">⚠️</span>
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Social Profile Form */}
          <form onSubmit={handleSaveProfile} className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg space-y-5">
            
            {/* Avatar Selector */}
            <div className="space-y-3 text-center">
              <div className="relative w-20 h-20 mx-auto rounded-full bg-gradient-to-tr from-[#E63946] to-[#F26522] flex items-center justify-center border-2 border-white/20 shadow-md">
                <span className="text-4xl select-none">{currentAvatarEmoji}</span>
                <span className="absolute -bottom-1 -right-1 bg-[#F26522] text-[9px] font-bold px-1.5 py-0.5 rounded-full border border-white/10 uppercase">
                  ACTIVE
                </span>
              </div>
              
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Choose Avatar Emoji
                </label>
                <div className="grid grid-cols-4 gap-2.5 max-w-xs mx-auto">
                  {AVATARS.map((av) => (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setSelectedAvatar(av.id)}
                      className={`p-2 rounded-xl text-xl hover:bg-white/5 border transition-all active:scale-95 ${
                        selectedAvatar === av.id
                          ? "border-[#F26522] bg-[#F26522]/10"
                          : "border-white/5 bg-[#0D1622]"
                      }`}
                      title={av.label}
                    >
                      {av.emoji}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Username */}
            <div>
              <label htmlFor="username" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                UndaSocial Username Handle
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-xs text-slate-400">@</span>
                <input
                  id="username"
                  type="text"
                  placeholder="username"
                  className="input-field pl-8 text-xs font-mono bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <span className="block text-[9px] text-slate-500 mt-1">
                Alphanumeric characters and underscores only. Visible on public leaderboards.
              </span>
            </div>

            {/* Biography */}
            <div>
              <label htmlFor="bio" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                About Me / Bio
              </label>
              <textarea
                id="bio"
                rows={3}
                placeholder="Share your betting style or achievements... (e.g. Accumulator Specialist)"
                className="input-field py-2 text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0 resize-none"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            {/* Favorite tags */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                My Favorite Markets
              </label>
              <div className="flex flex-wrap gap-2">
                {SPORT_TAGS.map((tag) => {
                  const isSelected = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`py-1 px-3 rounded-full text-[10px] font-semibold transition-all border ${
                        isSelected
                          ? "bg-[#F26522] border-[#F26522] text-white"
                          : "bg-white/5 border-white/5 text-slate-400 hover:bg-white/10"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Share Privacy Toggle */}
            <div className="flex items-center justify-between p-3.5 bg-white/5 rounded-xl border border-white/5">
              <div className="space-y-0.5">
                <span className="block text-xs font-bold text-white">Public Slips Leaderboard</span>
                <span className="block text-[9px] text-slate-400 max-w-[240px] leading-relaxed">
                  Allow other Sportsbook Platform players to view my open and settled bet slips on the social feed.
                </span>
              </div>
              
              <button
                type="button"
                onClick={() => setShareHistory(!shareHistory)}
                className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  shareHistory ? "bg-[#16A34A]" : "bg-slate-700"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    shareHistory ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSaving}
              className="w-full py-3.5 rounded-xl bg-[#F26522] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-xs flex items-center justify-center gap-1.5 mt-2"
            >
              {isSaving ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Saving profile...
                </>
              ) : (
                "Save Social Profile"
              )}
            </button>
          </form>

          {/* Social Security Banner Info */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-4 flex gap-3 shadow-md">
            <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-slate-400 shrink-0">
              <Shield size={16} />
            </div>
            <div className="space-y-1">
              <span className="block text-xs font-semibold text-white">Security & Privacy Guard</span>
              <p className="text-[10px] text-slate-400 leading-normal">
                Your mobile phone number, wallet balance, transaction records, and real payout amounts are **always private** and never visible to other players.
              </p>
            </div>
          </div>

        </div>
      </div>
    </PageShell>
  );
}
