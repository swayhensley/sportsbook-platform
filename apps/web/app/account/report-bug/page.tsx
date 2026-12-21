"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import { ROUTES } from "@/lib/constants";
import { ArrowLeft, Bug, Send, CheckCircle2, Loader2, Sparkles, Plus, Clock, Terminal } from "lucide-react";

type BugTicket = {
  id: string;
  category: string;
  description: string;
  steps: string;
  status: "UNDER_REVIEW" | "INVESTIGATING" | "RESOLVED";
  createdAt: string;
};

export default function ReportBugPage() {
  const [category, setCategory] = useState("UI_GLITCH");
  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState("");
  const [screenshot, setScreenshot] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [successTicketId, setSuccessTicketId] = useState("");

  const [tickets, setTickets] = useState<BugTicket[]>([]);

  // Load existing mock bug tickets on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("sportsbook_platform_bug_tickets");
      if (saved) {
        try {
          setTickets(JSON.parse(saved));
        } catch (e) {
          console.error("Failed to parse bug tickets", e);
        }
      }
    }
  }, []);

  const handleScreenshotChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setScreenshot(file.name); // Store filename for visual preview
    }
  };

  const handleSubmitBug = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;

    setIsSubmitting(true);

    const ticketId = `BUG-${Math.floor(10000 + Math.random() * 90000)}`;

    setTimeout(() => {
      setIsSubmitting(false);
      setIsSubmitted(true);
      setSuccessTicketId(ticketId);

      const newTicket: BugTicket = {
        id: ticketId,
        category: category.replace(/_/g, " "),
        description: description.trim(),
        steps: steps.trim(),
        status: "UNDER_REVIEW",
        createdAt: "Just now"
      };

      const updatedTickets = [newTicket, ...tickets];
      setTickets(updatedTickets);

      if (typeof window !== "undefined") {
        localStorage.setItem("sportsbook_platform_bug_tickets", JSON.stringify(updatedTickets));
      }

      // Reset form
      setCategory("UI_GLITCH");
      setDescription("");
      setSteps("");
      setScreenshot(null);
    }, 1500);
  };

  const getStatusBadge = (status: "UNDER_REVIEW" | "INVESTIGATING" | "RESOLVED") => {
    switch (status) {
      case "UNDER_REVIEW":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[8px] font-bold bg-amber-500/10 border border-amber-500/20 text-amber-400 uppercase tracking-wider">
            Under Review
          </span>
        );
      case "INVESTIGATING":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[8px] font-bold bg-[#0255F8]/10 border border-[#0255F8]/20 text-[#60a5fa] uppercase tracking-wider">
            Investigating
          </span>
        );
      case "RESOLVED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[8px] font-bold bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 uppercase tracking-wider">
            Fixed
          </span>
        );
    }
  };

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
              <h1 className="text-base font-heading font-bold text-white leading-tight">Report a Bug</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Help developers optimize Sportsbook Platform</span>
            </div>
          </div>

          {/* Dev Team Banner Info */}
          <div className="relative overflow-hidden bg-gradient-to-r from-[#1E296B] to-[#0D1622] rounded-2xl border border-white/5 p-4 flex items-center justify-between shadow-md">
            <div className="space-y-0.5 relative z-10">
              <span className="block text-[8px] font-bold text-[#F26522] uppercase tracking-wider">Developer Portal</span>
              <span className="block text-xs font-heading font-bold text-white">Direct Bug Reporting</span>
              <p className="text-[9px] text-slate-400 leading-normal max-w-xs mt-0.5">
                Spotted a layout glitch or failed wallet balance update? Report it below to notify our engineering team.
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-slate-400 shrink-0 border border-white/5">
              <Terminal size={16} />
            </div>
          </div>

          {/* Bug Form / Success card */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg">
            {isSubmitted ? (
              <div className="text-center py-6 space-y-4 animate-fade-in">
                <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto text-emerald-400">
                  <CheckCircle2 size={32} />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-heading font-bold text-sm text-white">Bug Report Logged!</h3>
                  <p className="text-[10px] font-mono text-amber-500 font-bold uppercase tracking-wider">Ticket ID: {successTicketId}</p>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto leading-relaxed">
                    Thank you! The developers have received your bug telemetry report. Check the tracker table below for status updates.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSubmitted(false)}
                  className="py-2.5 px-5 rounded-xl bg-[#F26522] hover:bg-[#D4561C] text-white font-bold text-xs transition-all mt-2 active:scale-95"
                >
                  Report Another Bug
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitBug} className="space-y-4">
                
                {/* Bug Category */}
                <div>
                  <label htmlFor="bug-category" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                    Where did the bug occur?
                  </label>
                  <select
                    id="bug-category"
                    className="input-field py-2.5 text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0 w-full rounded-xl"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="SPORTSBOOK">Sportsbook / Bet Placement</option>
                    <option value="CASINO">Casino Games (Crash/Slots)</option>
                    <option value="WALLET_BALANCE">M-Pesa Wallet / Balance</option>
                    <option value="UI_GLITCH">Layout Glitch / Styling Issue</option>
                    <option value="LOGIN_AUTH">Login / Register / Auth Gate</option>
                    <option value="OTHER">Other Issues</option>
                  </select>
                </div>

                {/* Bug Description */}
                <div>
                  <label htmlFor="bug-desc" className="block text-[11px] font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                    <span>Describe the Bug</span>
                    <span className="text-[9px] text-[#F26522] font-semibold uppercase">* required</span>
                  </label>
                  <textarea
                    id="bug-desc"
                    rows={4}
                    required
                    placeholder="Provide details of the bug (e.g. When I clicked withdrawal, the KES 500 select button did not respond...)"
                    className="input-field py-2 px-3 text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0 resize-none rounded-xl"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                {/* Steps to replicate */}
                <div>
                  <label htmlFor="bug-steps" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                    Steps to Reproduce (Optional)
                  </label>
                  <textarea
                    id="bug-steps"
                    rows={3}
                    placeholder="1. Go to Wallet&#10;2. Click Withdraw tab&#10;3. Select KES 500 option"
                    className="input-field py-2 px-3 text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0 resize-none rounded-xl font-mono text-[10px]"
                    value={steps}
                    onChange={(e) => setSteps(e.target.value)}
                  />
                </div>

                {/* Mock Screenshot Uploader */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                    Attach Screenshot / Image (Optional)
                  </label>
                  <div className="relative border border-dashed border-white/10 rounded-xl p-4 text-center bg-[#151E2E] hover:bg-[#1C283D] transition-colors cursor-pointer group">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleScreenshotChange}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <Plus size={18} className="text-slate-400 group-hover:text-white mx-auto mb-1.5 transition-colors" />
                    <span className="block text-[10px] text-slate-400 font-semibold group-hover:text-white transition-colors">
                      {screenshot ? `Selected: ${screenshot}` : "Click to select or drop screenshot"}
                    </span>
                    <span className="block text-[8px] text-slate-500 mt-0.5">PNG, JPG up to 5MB</span>
                  </div>
                </div>

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={!description.trim() || isSubmitting}
                  className="w-full py-3.5 rounded-xl bg-[#F26522] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Transmitting Bug Report...
                    </>
                  ) : (
                    <>
                      <Send size={12} /> Send Bug Report
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

          {/* ── Developer Ticket Tracker ── */}
          <div className="space-y-3">
            <h3 className="text-xs font-heading font-bold text-white uppercase tracking-wider px-1">
              Your Bug Tracker Tickets ({tickets.length})
            </h3>

            {tickets.length === 0 ? (
              <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-6 text-center space-y-2.5 shadow-md">
                <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center mx-auto text-slate-400">
                  <Bug size={16} />
                </div>
                <p className="text-[11px] font-semibold text-white">No bug reports submitted yet</p>
                <p className="text-[9px] text-slate-400 max-w-[280px] mx-auto leading-relaxed">
                  Your submitted bugs will appear here in real-time, allowing you to trace fixes and dev investigations.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className="bg-[#0D1622] rounded-2xl border border-white/5 p-4 flex flex-col gap-2.5 shadow-md"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono font-bold text-[#F26522]">{t.id}</span>
                        <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider bg-white/5 px-1.5 py-0.5 rounded">
                          {t.category}
                        </span>
                      </div>
                      {getStatusBadge(t.status)}
                    </div>
                    
                    <p className="text-[10px] text-slate-300 leading-normal bg-[#0A101A]/30 p-2.5 rounded-xl border border-white/5">
                      {t.description}
                    </p>

                    {t.steps && (
                      <div className="text-[9px] text-slate-400 font-mono leading-relaxed bg-[#151E2E]/40 p-2 rounded">
                        <span className="block text-[8px] text-slate-500 font-bold uppercase mb-1">Reproduction:</span>
                        {t.steps}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[8px] text-slate-500 font-medium pt-1">
                      <div className="flex items-center gap-1">
                        <Clock size={10} />
                        <span>Logged: {t.createdAt}</span>
                      </div>
                      <span className="text-emerald-400 font-bold uppercase">Telemetry synced ✓</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>
    </PageShell>
  );
}
