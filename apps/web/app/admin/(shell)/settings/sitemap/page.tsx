"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Map, Check, RefreshCw } from "lucide-react";

export default function SitemapXMLPage() {
  const [sitemapData, setSitemapData] = useState(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>https://sportsbook.example/</loc>\n    <lastmod>2026-06-14</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>\n  <url>\n    <loc>https://sportsbook.example/casino</loc>\n    <lastmod>2026-06-14</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n</urlset>`);
  const [saved, setSaved] = useState(false);
  const [generating, setGenerating] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleGenerate = () => {
    setGenerating(true);
    setTimeout(() => {
      setGenerating(false);
      // Simulate dynamic generation addition
      setSitemapData((prev) => prev + `\n  <url>\n    <loc>https://sportsbook.example/virtuals</loc>\n    <lastmod>2026-06-14</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`);
    }, 1500);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Sitemap XML</h1>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        
        {/* Header instructions */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Map className="h-4.5 w-4.5 text-[#4a3aff]" />
              Sitemap XML Editor
            </h3>
            <p className="text-xs text-slate-500 max-w-xl">
              Verify and update the raw Sitemap XML entries to help search engine crawlers map and index all active pages on your betting platform.
            </p>
          </div>
          
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-2 transition-all shadow-sm active:scale-95 disabled:opacity-60"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", generating && "animate-spin")} />
            {generating ? "Generating..." : "Regenerate Sitemap"}
          </button>
        </div>

        {/* XML Editor */}
        <div className="space-y-2">
          <textarea
            rows={12}
            value={sitemapData}
            onChange={(e) => setSitemapData(e.target.value)}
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
            {saved ? "✓ Saved Successfully" : "Save Sitemap.xml"}
          </button>
        </div>

      </form>
    </div>
  );
}
