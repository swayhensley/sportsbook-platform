"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { FileText, Edit, ArrowLeft, Check } from "lucide-react";

type PolicyPage = {
  id: string;
  title: string;
  slug: string;
  content: string;
  lastUpdated: string;
};

const INITIAL_PAGES: PolicyPage[] = [
  {
    id: "p1",
    title: "Privacy Policy",
    slug: "privacy-policy",
    content: "# Privacy Policy\n\nWe collect information to support your gameplay experience. All data is securely encrypted.",
    lastUpdated: "2026-05-10",
  },
  {
    id: "p2",
    title: "Terms of Service",
    slug: "terms-of-service",
    content: "# Terms of Service\n\nBy registering on Sportsbook Platform, you agree to our betting terms, limits, and age verify constraints.",
    lastUpdated: "2026-06-01",
  },
  {
    id: "p3",
    title: "Responsible Gaming",
    slug: "responsible-gaming",
    content: "# Responsible Gaming\n\nBetting is strictly 18+. We support self-exclusion and limit options.",
    lastUpdated: "2026-04-15",
  },
];

export default function PolicyPagesPage() {
  const [pages, setPages] = useState<PolicyPage[]>(INITIAL_PAGES);
  const [editingPage, setEditingPage] = useState<PolicyPage | null>(null);
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      setEditingPage(null);
    }, 2000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {!editingPage ? (
        /* ── LIST VIEW ── */
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Policy Pages</h1>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  <th className="px-6 py-4">Page Title</th>
                  <th className="px-6 py-4">Slug</th>
                  <th className="px-6 py-4 text-center">Last Updated</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {pages.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4 font-bold text-slate-900 flex items-center gap-2">
                      <FileText className="h-4.5 w-4.5 text-[#4a3aff]" />
                      {p.title}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-slate-500">
                      /pages/{p.slug}
                    </td>
                    <td className="px-6 py-4 text-center font-semibold text-slate-600">
                      {p.lastUpdated}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => setEditingPage(p)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 hover:border-[#4a3aff] hover:text-[#4a3aff] transition-colors"
                      >
                        <Edit className="h-3.5 w-3.5" />
                        Edit Content
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ── EDIT CONTENT VIEW ── */
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Edit {editingPage.title}
            </h1>
            <button
              type="button"
              onClick={() => setEditingPage(null)}
              className="inline-flex items-center gap-2 px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 rounded-xl text-sm font-bold text-slate-700 transition-all shadow-sm active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          </div>

          <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
            <div className="space-y-4">
              
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Page Heading Title</label>
                <input
                  type="text"
                  required
                  defaultValue={editingPage.title}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-[#4a3aff] font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Markdown Content Body</label>
                <textarea
                  rows={14}
                  required
                  defaultValue={editingPage.content}
                  className="w-full border border-slate-200 rounded-xl p-4 text-xs font-mono text-slate-800 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all"
                />
              </div>

            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                className={cn(
                  "w-full sm:w-64 py-3.5 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
                  saved
                    ? "bg-[#22c55e]"
                    : "bg-[#4a3aff] hover:bg-[#3528cc]"
                )}
              >
                {saved ? "✓ Saved Successfully" : "Save Policy"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
