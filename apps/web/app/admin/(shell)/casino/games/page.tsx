"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  Search,
  Plus,
  Edit,
  Trash2,
  Check,
  X,
  Gamepad,
  Sparkles,
  Eye,
  EyeOff,
  Filter,
} from "lucide-react";

type CasinoGame = {
  id: string;
  name: string;
  slug: string;
  provider: string;
  category: string;
  status: "Active" | "Inactive";
  image: string;
};

const INITIAL_GAMES: CasinoGame[] = [
  {
    id: "g1",
    name: "Aviator",
    slug: "aviator",
    provider: "Spribe",
    category: "Crash Games",
    status: "Active",
    image: "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "g2",
    name: "Sweet Bonanza",
    slug: "sweet-bonanza",
    provider: "Pragmatic Play",
    category: "Slots",
    status: "Active",
    image: "https://images.unsplash.com/photo-1581090700227-13617d58f35f?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "g3",
    name: "Spaceman",
    slug: "spaceman",
    provider: "Pragmatic Play",
    category: "Crash Games",
    status: "Active",
    image: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "g4",
    name: "Lightning Roulette",
    slug: "lightning-roulette",
    provider: "Evolution Gaming",
    category: "Live Casino",
    status: "Active",
    image: "https://images.unsplash.com/photo-1606167668584-78701c57f13d?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "g5",
    name: "Plinko",
    slug: "plinko",
    provider: "Spribe",
    category: "Table Games",
    status: "Inactive",
    image: "https://images.unsplash.com/photo-1596838132731-3301c3fd4317?w=80&auto=format&fit=crop&q=60",
  },
  {
    id: "g6",
    name: "Book of Dead",
    slug: "book-of-dead",
    provider: "Play'n GO",
    category: "Slots",
    status: "Active",
    image: "https://images.unsplash.com/photo-1511512578047-dfb367046420?w=80&auto=format&fit=crop&q=60",
  },
];

const PROVIDERS = ["All Providers", "Spribe", "Pragmatic Play", "Evolution Gaming", "Play'n GO", "NetEnt"];
const CATEGORIES = ["All Categories", "Slots", "Crash Games", "Live Casino", "Table Games"];

export default function CasinoGameListPage() {
  const [games, setGames] = useState<CasinoGame[]>(INITIAL_GAMES);
  const [search, setSearch] = useState("");
  const [selectedProvider, setSelectedProvider] = useState("All Providers");
  const [selectedCategory, setSelectedCategory] = useState("All Categories");
  const [isModalOpen, setIsModalOpen] = useState(false);

  // New Game Form state
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newProvider, setNewProvider] = useState("Pragmatic Play");
  const [newCategory, setNewCategory] = useState("Slots");
  const [newImage, setNewImage] = useState("");

  const handleToggleStatus = (id: string) => {
    setGames((prev) =>
      prev.map((g) =>
        g.id === id
          ? { ...g, status: g.status === "Active" ? "Inactive" : "Active" }
          : g
      )
    );
  };

  const handleAddGame = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName || !newSlug) return;

    const newGame: CasinoGame = {
      id: `g-${Date.now()}`,
      name: newName,
      slug: newSlug.toLowerCase().replace(/\s+/g, "-"),
      provider: newProvider,
      category: newCategory,
      status: "Active",
      image: newImage || "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=80&auto=format&fit=crop&q=60",
    };

    setGames((prev) => [newGame, ...prev]);
    setIsModalOpen(false);

    // Reset Form
    setNewName("");
    setNewSlug("");
    setNewImage("");
  };

  // Filtered games
  const filteredGames = games.filter((g) => {
    const matchesSearch =
      g.name.toLowerCase().includes(search.toLowerCase()) ||
      g.provider.toLowerCase().includes(search.toLowerCase());
    const matchesProvider =
      selectedProvider === "All Providers" || g.provider === selectedProvider;
    const matchesCategory =
      selectedCategory === "All Categories" || g.category === selectedCategory;
    return matchesSearch && matchesProvider && matchesCategory;
  });

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Casino Game List</h1>
        <button
          onClick={() => setIsModalOpen(true)}
          className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-2 transition-all shadow-md active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Add Game
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row gap-4 items-center justify-between">
        
        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search game or provider..."
            className="w-full border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
          
          {/* Provider Filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs">
            <span className="text-slate-400 font-semibold">Provider:</span>
            <select
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value)}
              className="bg-transparent font-bold text-slate-700 outline-none cursor-pointer"
            >
              {PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* Category Filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs">
            <span className="text-slate-400 font-semibold">Category:</span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent font-bold text-slate-700 outline-none cursor-pointer"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

        </div>
      </div>

      {/* Table Container */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="px-6 py-4">Game</th>
                <th className="px-6 py-4">Provider</th>
                <th className="px-6 py-4">Category</th>
                <th className="px-6 py-4 text-center">Status</th>
                <th className="px-6 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredGames.length > 0 ? (
                filteredGames.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4 font-bold text-slate-900">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                          <img
                            src={g.image}
                            alt={g.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <p className="font-bold text-slate-900">{g.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">slug: {g.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 font-semibold text-slate-600">
                      {g.provider}
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#eeecff] text-[#4a3aff]">
                        {g.category}
                      </span>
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
                          <Edit className="h-3.5 w-3.5" />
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
                          {g.status === "Active" ? (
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
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs font-semibold text-slate-400">
                    No casino games found matching the criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Game Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full overflow-hidden animate-[fadeIn_0.2s_ease-out]">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Gamepad className="h-4.5 w-4.5 text-[#4a3aff]" />
                Add New Casino Game
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleAddGame} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Game Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setNewSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
                  }}
                  placeholder="e.g. Sweet Bonanza"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Game Slug</label>
                <input
                  type="text"
                  required
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder="e.g. sweet-bonanza"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all bg-white font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Provider</label>
                  <select
                    value={newProvider}
                    onChange={(e) => setNewProvider(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-[#4a3aff] bg-white transition-all"
                  >
                    {PROVIDERS.filter((p) => p !== "All Providers").map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-[#4a3aff] bg-white transition-all"
                  >
                    {CATEGORIES.filter((c) => c !== "All Categories").map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Image URL (Optional)</label>
                <input
                  type="text"
                  value={newImage}
                  onChange={(e) => setNewImage(e.target.value)}
                  placeholder="https://example.com/image.jpg"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all bg-white"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2 rounded-lg transition-all shadow-md active:scale-95"
                >
                  Save Game
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
