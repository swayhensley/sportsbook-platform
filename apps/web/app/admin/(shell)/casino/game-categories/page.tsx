"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { ArrowUpDown, HelpCircle, Plus, Eye, EyeOff, LayoutGrid } from "lucide-react";

type LobbyGroup = {
  id: string;
  groupName: string;
  slug: string;
  mappedCategory: string;
  gamesDisplayed: number;
  order: number;
  status: "Active" | "Inactive";
};

const INITIAL_GROUPS: LobbyGroup[] = [
  {
    id: "g1",
    groupName: "Popular Games",
    slug: "popular",
    mappedCategory: "Slots / Crash",
    gamesDisplayed: 12,
    order: 1,
    status: "Active",
  },
  {
    id: "g2",
    groupName: "Trending Slots",
    slug: "trending-slots",
    mappedCategory: "Slots",
    gamesDisplayed: 18,
    order: 2,
    status: "Active",
  },
  {
    id: "g3",
    groupName: "Crash Lobby",
    slug: "crash-lobby",
    mappedCategory: "Crash Games",
    gamesDisplayed: 8,
    order: 3,
    status: "Active",
  },
  {
    id: "g4",
    groupName: "Live Casino Feature",
    slug: "live-casino-feature",
    mappedCategory: "Live Casino",
    gamesDisplayed: 10,
    order: 4,
    status: "Active",
  },
];

export default function CasinoGameCategoriesPage() {
  const [groups, setGroups] = useState<LobbyGroup[]>(INITIAL_GROUPS);

  const handleToggleStatus = (id: string) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === id
          ? { ...g, status: g.status === "Active" ? "Inactive" : "Active" }
          : g
      )
    );
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Casino Game Categories</h1>
        <button
          type="button"
          className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-2 transition-all shadow-md active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Add Group Mapping
        </button>
      </div>

      {/* Info Card */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 flex items-start gap-3 text-slate-600">
        <HelpCircle className="h-5 w-5 text-[#4a3aff] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Lobby Sections Configuration</h4>
          <p className="text-xs leading-relaxed text-slate-500">
            Configure how games are grouped and categorized on the customer-facing Casino lobby page. You can customize the sorting order, the category filters mapped to each section, and section visibility status.
          </p>
        </div>
      </div>

      {/* Table List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <th className="px-6 py-4">Sort Order</th>
              <th className="px-6 py-4">Section Name</th>
              <th className="px-6 py-4">Mapped Category</th>
              <th className="px-6 py-4 text-center">Items Display Limit</th>
              <th className="px-6 py-4 text-center">Status</th>
              <th className="px-6 py-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {groups.map((g) => (
              <tr key={g.id} className="hover:bg-slate-50/50 transition-colors">
                <td className="px-6 py-4">
                  <div className="flex items-center gap-2 font-bold text-slate-500 cursor-pointer">
                    <ArrowUpDown className="h-4 w-4 text-slate-400" />
                    <span>{g.order}</span>
                  </div>
                </td>
                <td className="px-6 py-4 font-bold text-slate-900">
                  <div className="flex items-center gap-2">
                    <LayoutGrid className="h-4.5 w-4.5 text-slate-400" />
                    <div>
                      <p>{g.groupName}</p>
                      <p className="text-[10px] text-slate-400 font-mono">slug: {g.slug}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4 font-semibold text-[#4a3aff]">
                  {g.mappedCategory}
                </td>
                <td className="px-6 py-4 text-center font-semibold text-slate-600">
                  {g.gamesDisplayed} games
                </td>
                <td className="px-6 py-4 text-center">
                  <span
                    className={cn(
                      "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold",
                      g.status === "Active"
                        ? "bg-green-50 text-green-600 border border-green-200"
                        : "bg-red-50 text-red-600 border border-red-200"
                    )}
                  >
                    {g.status}
                  </span>
                </td>
                <td className="px-6 py-4 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 hover:border-[#4a3aff] hover:text-[#4a3aff] transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(g.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-bold transition-colors",
                        g.status === "Active"
                          ? "border-red-100 text-red-600 bg-red-50/50 hover:bg-red-50 hover:border-red-300"
                          : "border-green-100 text-green-600 bg-green-50/50 hover:bg-green-50 hover:border-green-300"
                      )}
                    >
                      {g.status === "Active" ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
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
