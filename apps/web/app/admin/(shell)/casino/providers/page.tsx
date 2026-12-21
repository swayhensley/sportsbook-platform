"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Search, Plus, Edit, Check, Eye, EyeOff } from "lucide-react";

type Provider = {
  id: string;
  name: string;
  gamesCount: number;
  status: "Active" | "Inactive";
  logo: string;
};

const INITIAL_PROVIDERS: Provider[] = [
  {
    id: "p1",
    name: "Pragmatic Play",
    gamesCount: 154,
    status: "Active",
    logo: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "p2",
    name: "Spribe",
    gamesCount: 8,
    status: "Active",
    logo: "https://images.unsplash.com/photo-1620641788421-7a1c342ea42e?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "p3",
    name: "Evolution Gaming",
    gamesCount: 46,
    status: "Active",
    logo: "https://images.unsplash.com/photo-1618005198143-e5283b519a7f?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "p4",
    name: "Play'n GO",
    gamesCount: 112,
    status: "Active",
    logo: "https://images.unsplash.com/photo-1634017839464-5c339ebe3cb4?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "p5",
    name: "NetEnt",
    gamesCount: 98,
    status: "Inactive",
    logo: "https://images.unsplash.com/photo-1614850523459-c2f4c699c52e?w=80&auto=format&fit=crop&q=60",
  },
];

export default function CasinoProvidersPage() {
  const [providers, setProviders] = useState<Provider[]>(INITIAL_PROVIDERS);
  const [search, setSearch] = useState("");

  const handleToggleStatus = (id: string) => {
    setProviders((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, status: p.status === "Active" ? "Inactive" : "Active" }
          : p
      )
    );
  };

  const filteredProviders = providers.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Casino Providers</h1>
        <button
          type="button"
          className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-2 transition-all shadow-md active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Add Provider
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
            placeholder="Search provider..."
            className="w-full border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all"
          />
        </div>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredProviders.map((p) => (
          <div
            key={p.id}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-4 hover:border-[#4a3aff]/30 transition-all duration-200"
          >
            {/* Header info */}
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-50 border border-slate-100 shrink-0">
                <img src={p.logo} alt={p.name} className="w-full h-full object-cover" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm leading-snug">{p.name}</h3>
                <p className="text-xs text-[#4a3aff] font-bold">{p.gamesCount} games active</p>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <span
                className={cn(
                  "inline-flex items-center px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border",
                  p.status === "Active"
                    ? "bg-green-50 text-green-600 border-green-200"
                    : "bg-red-50 text-red-600 border-red-200"
                )}
              >
                {p.status}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="p-1.5 border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-50 hover:border-[#4a3aff] hover:text-[#4a3aff] transition-colors"
                >
                  <Edit className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStatus(p.id)}
                  className={cn(
                    "p-1.5 border rounded-lg transition-colors",
                    p.status === "Active"
                      ? "border-red-100 text-red-600 bg-red-50/50 hover:bg-red-50 hover:border-red-300"
                      : "border-green-100 text-green-600 bg-green-50/50 hover:bg-green-50 hover:border-green-300"
                  )}
                >
                  {p.status === "Active" ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
