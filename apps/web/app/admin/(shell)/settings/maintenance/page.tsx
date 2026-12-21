"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  Upload,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Type,
  Link as LinkIcon,
  Image as ImageIcon,
  ChevronDown,
  Sparkles,
} from "lucide-react";

export default function MaintenanceModePage() {
  const [isEnabled, setIsEnabled] = useState(false);
  const [description, setDescription] = useState("We'll Be Right Back!");
  const [isSaved, setIsSaved] = useState(false);
  const [imageUrl, setImageUrl] = useState("/assets/maintenance.svg"); // Placeholder or fallback UI

  // Toolbar state mockups
  const [fontSize, setFontSize] = useState("18px");
  const [fontFamily, setFontFamily] = useState("Outfit");
  const [fontFormat, setFontFormat] = useState("Heading 1");

  const handleToggle = () => {
    setIsEnabled(!isEnabled);
    setIsSaved(false);
  };

  const handleSave = () => {
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Maintenance Mode</h1>

      {/* Main card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-6">
        
        {/* Status toggle */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
            Status
          </label>
          <button
            type="button"
            onClick={handleToggle}
            className={cn(
              "w-48 py-3 rounded-lg text-white font-bold text-sm tracking-wide transition-all duration-150 active:scale-[0.98] shadow-sm flex items-center justify-center gap-2",
              isEnabled
                ? "bg-[#22c55e] hover:bg-[#16a34a] shadow-green-100"
                : "bg-[#ef4444] hover:bg-[#dc2626] shadow-red-200"
            )}
          >
            <span className={cn("w-2 h-2 rounded-full bg-white animate-pulse", !isEnabled && "animate-none")} />
            {isEnabled ? "Enabled" : "Disabled"}
          </button>
        </div>

        {/* Configuration Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Side: Image Upload */}
          <div className="lg:col-span-5 space-y-3">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Image
            </label>
            <div className="relative group border border-slate-200 rounded-2xl overflow-hidden bg-slate-50 flex flex-col items-center justify-center p-6 min-h-[300px]">
              
              {/* Construction Mock Image SVG */}
              <div className="w-full max-w-[280px] h-[180px] flex items-center justify-center">
                <svg
                  viewBox="0 0 200 150"
                  className="w-full h-full text-slate-400"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  {/* Crane structure */}
                  <path d="M40 130 H160" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
                  <path d="M60 130 V30" stroke="#64748b" strokeWidth="6" />
                  <path d="M60 40 L160 40" stroke="#475569" strokeWidth="4" />
                  <path d="M140 40 V70" stroke="#94a3b8" strokeWidth="2" strokeDasharray="3 3" />
                  
                  {/* Gears / Cogwheels */}
                  <circle cx="150" cy="110" r="20" stroke="#3b82f6" strokeWidth="3" strokeDasharray="6 3" className="animate-[spin_10s_linear_infinite]" />
                  <circle cx="125" cy="122" r="12" stroke="#60a5fa" strokeWidth="2.5" strokeDasharray="4 2" className="animate-[spin_8s_linear_infinite_reverse]" />
                  
                  {/* Maintenance Sign */}
                  <rect x="75" y="65" width="60" height="35" rx="6" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="2" />
                  <path d="M90 77 H120 M90 85 H110" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />
                  <circle cx="120" cy="85" r="4" fill="#3b82f6" />
                  
                  {/* Tiny worker silhouette */}
                  <circle cx="50" cy="100" r="6" fill="#64748b" />
                  <path d="M42 120 C42 108 58 108 58 120" fill="#64748b" />
                  <rect x="47" y="92" width="6" height="3" fill="#f59e0b" rx="1" /> {/* Yellow hard hat */}
                </svg>
              </div>

              {/* Upload Button Overlay */}
              <button
                type="button"
                className="absolute bottom-4 right-4 w-11 h-11 rounded-full bg-[#4a3aff] text-white flex items-center justify-center shadow-lg hover:bg-[#3528cc] transition-all duration-200 active:scale-95"
              >
                <Upload className="h-5 w-5" />
              </button>
            </div>
            
            <p className="text-xs text-slate-500 leading-relaxed">
              Supported Files: <span className="font-semibold text-slate-700">.png, .jpg, .jpeg</span>.
              <br />
              Image will be resized into <span className="font-semibold text-slate-700">660x325px</span>
            </p>
          </div>

          {/* Right Side: Description Editor */}
          <div className="lg:col-span-7 space-y-3">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Description
            </label>

            {/* WYSIWYG Editor Layout Mock */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm flex flex-col min-h-[350px]">
              
              {/* Toolbar */}
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center gap-1.5 text-slate-600 select-none">
                <button type="button" className="p-1.5 hover:bg-slate-200/60 rounded text-slate-700 transition-colors">
                  <Bold className="h-4 w-4" />
                </button>
                <button type="button" className="p-1.5 hover:bg-slate-200/60 rounded text-slate-700 transition-colors">
                  <Italic className="h-4 w-4" />
                </button>
                <button type="button" className="p-1.5 hover:bg-slate-200/60 rounded text-slate-700 transition-colors">
                  <Underline className="h-4 w-4" />
                </button>

                <div className="h-4 w-[1px] bg-slate-300 mx-1.5" />

                <button type="button" className="p-1.5 hover:bg-slate-200/60 rounded text-slate-700 transition-colors">
                  <AlignLeft className="h-4 w-4" />
                </button>
                <button type="button" className="p-1.5 bg-slate-200/80 rounded text-slate-700 transition-colors">
                  <AlignCenter className="h-4 w-4" />
                </button>
                <button type="button" className="p-1.5 hover:bg-slate-200/60 rounded text-slate-700 transition-colors">
                  <AlignRight className="h-4 w-4" />
                </button>
                <button type="button" className="p-1.5 hover:bg-slate-200/60 rounded text-slate-700 transition-colors">
                  <AlignJustify className="h-4 w-4" />
                </button>

                <div className="h-4 w-[1px] bg-slate-300 mx-1.5" />

                {/* Font Size Selector */}
                <div className="relative flex items-center bg-white border border-slate-200 rounded px-2 py-1 text-xs gap-1 cursor-pointer hover:border-slate-300">
                  <span>Font Size...</span>
                  <ChevronDown className="h-3 w-3 text-slate-400" />
                </div>

                {/* Font Family Selector */}
                <div className="relative flex items-center bg-white border border-slate-200 rounded px-2 py-1 text-xs gap-1 cursor-pointer hover:border-slate-300">
                  <span>Font Family</span>
                  <ChevronDown className="h-3 w-3 text-slate-400" />
                </div>

                {/* Font Format Selector */}
                <div className="relative flex items-center bg-white border border-slate-200 rounded px-2 py-1 text-xs gap-1 cursor-pointer hover:border-slate-300">
                  <span>Font Format</span>
                  <ChevronDown className="h-3 w-3 text-slate-400" />
                </div>

                <div className="h-4 w-[1px] bg-slate-300 mx-1.5" />

                <button type="button" className="p-1.5 hover:bg-slate-200/60 rounded text-slate-700 transition-colors">
                  <LinkIcon className="h-4 w-4" />
                </button>
                <button type="button" className="p-1.5 hover:bg-slate-200/60 rounded text-slate-700 transition-colors">
                  <ImageIcon className="h-4 w-4" />
                </button>
              </div>

              {/* Editor Workspace Area */}
              <div className="flex-1 p-6 flex flex-col justify-center items-center">
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter maintenance title..."
                  className="w-full text-center text-2xl font-bold text-slate-800 outline-none border-b border-transparent focus:border-slate-200 pb-2 max-w-lg"
                  style={{ fontFamily: "Outfit, sans-serif" }}
                />
                <p className="text-center text-sm text-slate-400 mt-2">
                  Use this screen to alert bettors that we are performing scheduled upgrades.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="flex justify-end pt-4 border-t border-slate-100">
          <button
            id="maintenance-submit"
            type="button"
            onClick={handleSave}
            className={cn(
              "w-full sm:w-64 py-3 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
              isSaved
                ? "bg-[#22c55e] shadow-green-200"
                : "bg-[#4a3aff] hover:bg-[#3528cc] shadow-[#4a3aff]/30"
            )}
          >
            {isSaved ? "✓ Saved Successfully" : "Submit"}
          </button>
        </div>

      </div>
    </div>
  );
}
