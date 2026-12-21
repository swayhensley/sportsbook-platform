"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Bot, Check } from "lucide-react";

export default function RobotsTXTPage() {
  const [robotsData, setRobotsData] = useState(`# Robots.txt file\nUser-agent: *\nDisallow: /admin/\nDisallow: /api/\nDisallow: /betslip/\n\nSitemap: https://sportsbook.example/sitemap.xml`);
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Robots.txt</h1>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        
        {/* Header instructions */}
        <div className="space-y-1.5 pb-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Bot className="h-4.5 w-4.5 text-[#4a3aff]" />
            Robots.txt Crawl Control
          </h3>
          <p className="text-xs text-slate-500 max-w-xl">
            Configure directives for web crawlers (like Googlebot, Bingbot) specifying which parts of the site they are allowed to crawl.
          </p>
        </div>

        {/* Text Area */}
        <div className="space-y-2">
          <textarea
            rows={10}
            value={robotsData}
            onChange={(e) => setRobotsData(e.target.value)}
            className="w-full border border-slate-200 rounded-xl p-4 text-xs font-mono text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all resize-y leading-normal"
          />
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
            {saved ? "✓ Saved Successfully" : "Save Robots.txt"}
          </button>
        </div>

      </form>
    </div>
  );
}
