"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Layout, Globe, Mail, Phone, ExternalLink, Check } from "lucide-react";

export default function ManageFrontendPage() {
  const [heroTitle, setHeroTitle] = useState("Premium Sports Betting & Casino Lobby");
  const [heroSubtitle, setHeroSubtitle] = useState("Join Sportsbook Platform today and claim up to 100% registration match bonus on your first deposit.");
  const [footerCopy, setFooterCopy] = useState("© 2026 Sportsbook Platform. All rights reserved. Registered under BCLB license number 1289-A.");
  
  // Announcement Marquee
  const [showMarquee, setShowMarquee] = useState(true);
  const [marqueeText, setMarqueeText] = useState("🚀 MPesa Instant Deposit has been updated. Payout requests are now processed automatically within 2 minutes!");

  // Contact Info
  const [contactEmail, setContactEmail] = useState("support@sportsbook.example");
  const [contactPhone, setContactPhone] = useState("+254 700 000 000");

  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Manage Frontend</h1>

      <form onSubmit={handleSave} className="space-y-6">
        
        {/* Main Content Layout Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Card 1: Homepage Hero Section */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Layout className="h-4.5 w-4.5 text-[#4a3aff]" />
              Hero Banner Section
            </h3>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Hero Heading Title</label>
                <input
                  type="text"
                  required
                  value={heroTitle}
                  onChange={(e) => setHeroTitle(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Hero Description Subtitle</label>
                <textarea
                  rows={3}
                  required
                  value={heroSubtitle}
                  onChange={(e) => setHeroSubtitle(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl p-4 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all resize-none"
                />
              </div>
            </div>
          </div>

          {/* Card 2: Announcement Marquee settings */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe className="h-4.5 w-4.5 text-[#4a3aff]" />
                Announcement Bar (Marquee)
              </h3>
              <button
                type="button"
                onClick={() => setShowMarquee(!showMarquee)}
                className={cn(
                  "px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border",
                  showMarquee ? "bg-green-50 text-green-600 border-green-200" : "bg-red-50 text-red-600 border-red-200"
                )}
              >
                {showMarquee ? "Visible" : "Hidden"}
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Banner Notice Text</label>
                <textarea
                  rows={3}
                  required
                  value={marqueeText}
                  onChange={(e) => setMarqueeText(e.target.value)}
                  placeholder="Insert custom marquee updates..."
                  className="w-full border border-slate-200 rounded-xl p-4 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all resize-none"
                />
              </div>
            </div>
          </div>

          {/* Card 3: Footer and Copyright */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Layout className="h-4.5 w-4.5 text-[#4a3aff]" />
              Footer & Compliance Text
            </h3>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Copyright / Legal text</label>
              <textarea
                rows={4}
                required
                value={footerCopy}
                onChange={(e) => setFooterCopy(e.target.value)}
                className="w-full border border-slate-200 rounded-xl p-4 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all resize-none"
              />
            </div>
          </div>

          {/* Card 4: Support & Contact Details */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Mail className="h-4.5 w-4.5 text-[#4a3aff]" />
              Branded Contact Directory
            </h3>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  Support Email Address
                </label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  Support Phone Number
                </label>
                <input
                  type="text"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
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
            {saved ? "✓ Saved Successfully" : "Submit Settings"}
          </button>
        </div>

      </form>
    </div>
  );
}
