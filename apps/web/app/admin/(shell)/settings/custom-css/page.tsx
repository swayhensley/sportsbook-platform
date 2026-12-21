"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Code2, Check } from "lucide-react";

export default function CustomCSSPage() {
  const [cssCode, setCssCode] = useState(`/* Write custom css overrides here */\n.hero-banner {\n  background: linear-gradient(135deg, #0c1630 0%, #4a3aff 100%);\n}\n\n.betslip-header {\n  border-bottom: 2px solid #eeecff;\n}`);
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Custom CSS</h1>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        
        {/* Header instructions */}
        <div className="space-y-1.5 pb-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Code2 className="h-4.5 w-4.5 text-[#4a3aff]" />
            Inject Custom CSS Styles
          </h3>
          <p className="text-xs text-slate-500 max-w-xl">
            You can write custom CSS overrides to modify the styling (colors, layout spacing, backgrounds, borders) of the customer-facing sports betting and casino frontend application.
          </p>
        </div>

        {/* CSS Textarea Editor */}
        <div className="space-y-2 relative">
          <div className="absolute left-4 top-3 flex flex-col items-center gap-1 text-[10px] text-slate-300 font-mono select-none pointer-events-none">
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>
          
          <textarea
            rows={12}
            value={cssCode}
            onChange={(e) => setCssCode(e.target.value)}
            className="w-full border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-xs font-mono text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all resize-y leading-normal"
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
            {saved ? "✓ Saved Successfully" : "Inject Styles"}
          </button>
        </div>

      </form>
    </div>
  );
}
