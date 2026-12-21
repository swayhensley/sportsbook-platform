"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Search, Plus, Edit, Eye, EyeOff } from "lucide-react";

type CasinoCategory = {
  id: string;
  name: string;
  gamesCount: number;
  status: "Active" | "Inactive";
  icon: string;
};

const INITIAL_CATEGORIES: CasinoCategory[] = [
  { id: "c1", name: "Slots", gamesCount: 212, status: "Active", icon: "🎰" },
  { id: "c2", name: "Crash Games", gamesCount: 15, status: "Active", icon: "💥" },
  { id: "c3", name: "Live Casino", gamesCount: 54, status: "Active", icon: "🎲" },
  { id: "c4", name: "Table Games", gamesCount: 32, status: "Active", icon: "🃏" },
  { id: "c5", name: "Virtuals", gamesCount: 18, status: "Inactive", icon: "🎮" },
];

export default function CasinoCategoriesPage() {
  const [categories, setCategories] = useState<CasinoCategory[]>(INITIAL_CATEGORIES);
  const [search, setSearch] = useState("");

  const handleToggleStatus = (id: string) => {
    setCategories((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, status: c.status === "Active" ? "Inactive" : "Active" }
          : c
      )
    );
  };

  const filteredCategories = categories.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Casino Categories</h1>
        <button
          type="button"
          className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-2 transition-all shadow-md active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Add Category
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search category..."
            className="w-full border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all"
          />
        </div>
      </div>

      {/* Grid */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <th className="px-6 py-4">Icon</th>
              <th className="px-6 py-4">Category Name</th>
              <th className="px-6 py-4 text-center">Total Games</th>
              <th className="px-6 py-4 text-center">Status</th>
              <th className="px-6 py-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filteredCategories.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/50 transition-colors">
                <td className="px-6 py-4 text-2xl">{c.icon}</td>
                <td className="px-6 py-4 font-bold text-slate-900">{c.name}</td>
                <td className="px-6 py-4 text-center font-semibold text-slate-600">
                  {c.gamesCount}
                </td>
                <td className="px-6 py-4 text-center">
                  <span
                    className={cn(
                      "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold",
                      c.status === "Active"
                        ? "bg-green-50 text-green-600 border border-green-200"
                        : "bg-red-50 text-red-600 border border-red-200"
                    )}
                  >
                    {c.status}
                  </span>
                </td>
                <td className="px-6 py-4 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 hover:border-[#4a3aff] hover:text-[#4a3aff] transition-colors"
                    >
                      <Edit className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(c.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-bold transition-colors",
                        c.status === "Active"
                          ? "border-red-100 text-red-600 bg-red-50/50 hover:bg-red-50 hover:border-red-300"
                          : "border-green-100 text-green-600 bg-green-50/50 hover:bg-green-50 hover:border-green-300"
                      )}
                    >
                      {c.status === "Active" ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Disable
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Enable
                        </>
                      )}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
