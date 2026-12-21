"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Cookie, Check } from "lucide-react";

export default function GDPRCookiePage() {
  const [gdprActive, setGdprActive] = useState(true);
  const [cookieHeader, setCookieHeader] = useState("GDPR Cookie Consent Policy");
  const [cookieDesc, setCookieDesc] = useState("We use cookies to personalize content, ads, social features, and analyze our traffic. By clicking Accept, you consent to our privacy terms.");
  const [btnText, setBtnText] = useState("Accept cookies");
  const [policyLink, setPolicyLink] = useState("/pages/privacy-policy");

  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">GDPR Cookie Setting</h1>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        
        {/* Toggle Switch */}
        <div className="space-y-2 pb-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Cookie className="h-4.5 w-4.5 text-[#4a3aff]" />
              GDPR Cookie Policy Module
            </h3>
            <p className="text-xs text-slate-500 max-w-md mt-1">
              Enable cookie usage notice for compliance with international data regulations.
            </p>
          </div>
          
          <button
            type="button"
            onClick={() => setGdprActive(!gdprActive)}
            className={cn(
              "w-32 py-2 rounded-lg text-white font-bold text-xs tracking-wide transition-all",
              gdprActive ? "bg-[#22c55e] hover:bg-[#16a34a]" : "bg-[#ef4444] hover:bg-[#dc2626]"
            )}
          >
            {gdprActive ? "Enabled" : "Disabled"}
          </button>
        </div>

        {/* Input Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Cookie Notice Header</label>
            <input
              type="text"
              required={gdprActive}
              value={cookieHeader}
              onChange={(e) => setCookieHeader(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Accept Button text</label>
            <input
              type="text"
              required={gdprActive}
              value={btnText}
              onChange={(e) => setBtnText(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff]"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-bold text-slate-700">GDPR Compliance Description notice</label>
            <textarea
              rows={4}
              required={gdprActive}
              value={cookieDesc}
              onChange={(e) => setCookieDesc(e.target.value)}
              className="w-full border border-slate-200 rounded-xl p-4 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] resize-none"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-bold text-slate-700">Policy Page Url link</label>
            <input
              type="text"
              required={gdprActive}
              value={policyLink}
              onChange={(e) => setPolicyLink(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff]"
            />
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
            {saved ? "✓ Saved Successfully" : "Submit Configuration"}
          </button>
        </div>

      </form>
    </div>
  );
}
