"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { LogIn, Globe, Check, AlertCircle } from "lucide-react";

export default function SocialLoginSettingPage() {
  const [googleActive, setGoogleActive] = useState(true);
  const [googleClientId, setGoogleClientId] = useState("981329871329-googleclientid.apps.googleusercontent.com");
  const [googleSecret, setGoogleSecret] = useState("GOCSPX-googlesecretkeyhere");

  const [facebookActive, setFacebookActive] = useState(false);
  const [facebookAppId, setFacebookAppId] = useState("");
  const [facebookAppSecret, setFacebookAppSecret] = useState("");

  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Social Login Setting</h1>

      <form onSubmit={handleSave} className="space-y-6">
        
        {/* Layout Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Card 1: Google OAuth */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <LogIn className="h-4.5 w-4.5 text-[#4a3aff]" />
                Google Authentication
              </h3>
              <button
                type="button"
                onClick={() => setGoogleActive(!googleActive)}
                className={cn(
                  "px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border",
                  googleActive ? "bg-green-50 text-green-600 border-green-200" : "bg-red-50 text-red-600 border-red-200"
                )}
              >
                {googleActive ? "Enabled" : "Disabled"}
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Client ID *</label>
                <input
                  type="text"
                  required={googleActive}
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Client Secret *</label>
                <input
                  type="password"
                  required={googleActive}
                  value={googleSecret}
                  onChange={(e) => setGoogleSecret(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-mono"
                />
              </div>

              <div className="text-[10px] text-slate-400 bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                Authorized redirect URI: <span className="font-mono text-slate-600 font-bold select-all">https://api.sportsbook.example/auth/google/callback</span>
              </div>
            </div>
          </div>

          {/* Card 2: Facebook OAuth */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <LogIn className="h-4.5 w-4.5 text-[#4a3aff]" />
                Facebook Authentication
              </h3>
              <button
                type="button"
                onClick={() => setFacebookActive(!facebookActive)}
                className={cn(
                  "px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border",
                  facebookActive ? "bg-green-50 text-green-600 border-green-200" : "bg-red-50 text-red-600 border-red-200"
                )}
              >
                {facebookActive ? "Enabled" : "Disabled"}
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">App ID *</label>
                <input
                  type="text"
                  required={facebookActive}
                  value={facebookAppId}
                  onChange={(e) => setFacebookAppId(e.target.value)}
                  placeholder="Insert Facebook App ID..."
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">App Secret *</label>
                <input
                  type="password"
                  required={facebookActive}
                  value={facebookAppSecret}
                  onChange={(e) => setFacebookAppSecret(e.target.value)}
                  placeholder="Insert Facebook App Secret..."
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-mono"
                />
              </div>

              <div className="text-[10px] text-slate-400 bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                Authorized redirect URI: <span className="font-mono text-slate-600 font-bold select-all">https://api.sportsbook.example/auth/facebook/callback</span>
              </div>
            </div>
          </div>

        </div>

        {/* Submit */}
        <div className="flex justify-end pt-4 border-t border-slate-100">
          <button
            type="submit"
            className={cn(
              "w-full sm:w-64 py-3.5 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
              saved
                ? "bg-[#22c55e] shadow-green-200"
                : "bg-[#4a3aff] hover:bg-[#3528cc] shadow-[#4a3aff]/30"
            )}
          >
            {saved ? "✓ Saved Successfully" : "Save Social Config"}
          </button>
        </div>

      </form>
    </div>
  );
}
