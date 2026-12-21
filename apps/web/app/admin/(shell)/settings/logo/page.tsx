"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Upload, ImageIcon, Check } from "lucide-react";

export default function LogoFaviconPage() {
  const [logoDark, setLogoDark] = useState("/assets/logo.jpeg");
  const [logoLight, setLogoLight] = useState("/assets/logo.jpeg"); // Fallback fallback logo
  const [favicon, setFavicon] = useState("/assets/logo.jpeg"); // Fallback favicon
  const [saved, setSaved] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Logo & Favicon Setting</h1>

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* Upload Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          {/* Card 1: Logo for Dark Background */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.02)] flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Logo For Dark Background
              </h3>
              
              {/* Preview Box - Dark background */}
              <div className="bg-[#0c1630] border border-[#1b2b4e] rounded-xl p-6 flex items-center justify-center min-h-[140px] relative group overflow-hidden">
                <img
                  src={logoDark}
                  alt="Logo Dark Background"
                  className="max-h-12 w-auto object-contain"
                />
                
                {/* Upload overlay */}
                <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="bg-white/90 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    Change Image
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-[11px] text-slate-500 leading-normal">
                Supported Files: <span className="font-semibold text-slate-700">.png, .jpg, .jpeg</span>
                <br />
                Recommendation: <span className="font-semibold text-slate-700">350 x 75 px</span>
              </div>
              <button
                type="button"
                className="w-full py-2.5 bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 transition-colors"
              >
                Select Logo
              </button>
            </div>
          </div>

          {/* Card 2: Logo for Light Background */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.02)] flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Logo For Light Background
              </h3>
              
              {/* Preview Box - Light background */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 flex items-center justify-center min-h-[140px] relative group overflow-hidden">
                <img
                  src={logoLight}
                  alt="Logo Light Background"
                  className="max-h-12 w-auto object-contain"
                />
                
                {/* Upload overlay */}
                <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="bg-white/90 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    Change Image
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-[11px] text-slate-500 leading-normal">
                Supported Files: <span className="font-semibold text-slate-700">.png, .jpg, .jpeg</span>
                <br />
                Recommendation: <span className="font-semibold text-slate-700">350 x 75 px</span>
              </div>
              <button
                type="button"
                className="w-full py-2.5 bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 transition-colors"
              >
                Select Logo
              </button>
            </div>
          </div>

          {/* Card 3: Favicon */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.02)] flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Favicon
              </h3>
              
              {/* Preview Box - Square Favicon shape */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 flex items-center justify-center min-h-[140px] relative group overflow-hidden">
                <div className="w-14 h-14 bg-white border border-slate-200 rounded-xl flex items-center justify-center shadow-sm overflow-hidden p-2">
                  <img
                    src={favicon}
                    alt="Favicon Preview"
                    className="w-full h-full object-contain"
                  />
                </div>
                
                {/* Upload overlay */}
                <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="bg-white/90 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    Change Image
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-[11px] text-slate-500 leading-normal">
                Supported Files: <span className="font-semibold text-slate-700">.png, .ico</span>
                <br />
                Recommendation: <span className="font-semibold text-slate-700">128 x 128 px</span>
              </div>
              <button
                type="button"
                className="w-full py-2.5 bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 transition-colors"
              >
                Select Favicon
              </button>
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
            {saved ? (
              <span className="flex items-center justify-center gap-1.5">
                <Check className="h-4.5 w-4.5 stroke-[3px]" />
                Saved Successfully
              </span>
            ) : (
              "Submit"
            )}
          </button>
        </div>

      </form>
    </div>
  );
}
