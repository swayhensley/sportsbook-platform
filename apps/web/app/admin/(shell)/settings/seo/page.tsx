"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Globe, Upload, Check, ImageIcon } from "lucide-react";

export default function SEOConfigurationPage() {
  const [metaTitle, setMetaTitle] = useState("Sportsbook Platform — Premium Sports Betting & Casino Lobby");
  const [metaKeywords, setMetaKeywords] = useState("betting, sports betting, casino, slot games, crash games, Kenya, instant cashout, MPesa betting");
  const [metaDesc, setMetaDesc] = useState("Sportsbook Platform is Kenya's premium sportsbook and casino platform. Bet on live sports, virtual leagues, and enjoy slots or crash games with instant MPesa payments.");
  const [socialImage, setSocialImage] = useState("/assets/logo.jpeg");

  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">SEO Configuration</h1>

      <form onSubmit={handleSave} className="space-y-6">
        
        {/* Layout Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Left Column: Meta Fields */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Globe className="h-4.5 w-4.5 text-[#4a3aff]" />
              Meta Tags Configuration
            </h3>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Meta Title</label>
                <input
                  type="text"
                  required
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Meta Keywords (Comma separated)</label>
                <textarea
                  rows={2}
                  required
                  value={metaKeywords}
                  onChange={(e) => setMetaKeywords(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl p-4 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Meta Description</label>
                <textarea
                  rows={4}
                  required
                  value={metaDesc}
                  onChange={(e) => setMetaDesc(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl p-4 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all"
                />
              </div>
            </div>
          </div>

          {/* Right Column: Social Share Image */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4 text-center">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 text-left flex items-center gap-2">
              <ImageIcon className="h-4.5 w-4.5 text-[#4a3aff]" />
              Social Sharing Image
            </h3>

            <div className="relative group border border-slate-100 rounded-2xl overflow-hidden bg-slate-50 flex flex-col items-center justify-center p-6 min-h-[160px]">
              <img
                src={socialImage}
                alt="Social Meta Banner"
                className="w-20 h-20 object-contain"
              />
              <button
                type="button"
                className="absolute bottom-3 right-3 w-8 h-8 rounded-full bg-[#4a3aff] text-white flex items-center justify-center shadow-md hover:bg-[#3528cc] transition-all"
              >
                <Upload className="h-4 w-4" />
              </button>
            </div>
            
            <p className="text-[11px] text-slate-500 text-left leading-relaxed">
              This image is displayed as a thumbnail preview when your website is shared on social platforms like Twitter, Telegram, or WhatsApp.
              <br />
              Supported files: <span className="font-semibold text-slate-700">.png, .jpg, .jpeg</span>
            </p>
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
            {saved ? "✓ Saved Successfully" : "Save Meta Config"}
          </button>
        </div>

      </form>
    </div>
  );
}
