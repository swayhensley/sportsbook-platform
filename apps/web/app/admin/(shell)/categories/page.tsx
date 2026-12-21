"use client";

import { useState } from "react";
import {
  Search,
  Plus,
  RefreshCw,
  X,
  AlertCircle,
  ExternalLink,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";

/* ──────────────────────────────────────────────
   Types
────────────────────────────────────────────── */
type Category = {
  id: string;
  name: string;
  nameInApi: string;
  slug: string;
  icon: string;
  leagues: number;
  teams: number;
  status: "Active" | "Inactive";
};

/* ──────────────────────────────────────────────
   Add New Category Modal
────────────────────────────────────────────── */
function AddCategoryModal({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({
    name: "",
    nameInApi: "",
    slug: "",
    icon: "",
    status: "Active",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Frontend-only: just close the modal — backend integration pending
    alert("Category saved (frontend only — backend pending).");
    onClose();
  };

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Modal panel */}
      <div className="relative w-full max-w-lg mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Add New Category</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 transition-colors rounded-lg p-1"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Info banner */}
          <div className="rounded-xl bg-[#e8f4fd] border border-[#b3d9f7] p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[#1a7fc1] shrink-0" />
              <p className="text-sm font-bold text-[#1a5c8a]">Automatic Add Info</p>
            </div>
            <p className="text-xs text-[#1e6fa0] leading-relaxed">
              You can manually add new categories here or import them from the API.
              If the &quot;Name in API&quot; field matches the Odds API Sports group name, all leagues
              in that category will be automatically fetched when the Fetch Leagues cron job runs on
              the server. Otherwise, you will need to add them manually.{" "}
              <span className="text-[#c0392b] font-semibold">
                If the &quot;Name in API&quot; does not match the sports group name in the Odds API,
                leagues for that category cannot be fetched.
              </span>{" "}
              <a
                href="#"
                className="inline-flex items-center gap-0.5 text-[#1a7fc1] underline font-semibold hover:text-[#1a5c8a] transition-colors"
                onClick={(e) => e.preventDefault()}
              >
                Click here to see the Odds API sports group names
                <ExternalLink className="h-3 w-3 ml-0.5" />
              </a>
            </p>
          </div>

          {/* Form */}
          <form id="add-category-form" onSubmit={handleSubmit} className="space-y-4">
            {/* Name */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Name <span className="text-red-500">*</span>
              </label>
              <input
                id="cat-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/20 transition-all"
                placeholder="e.g. Football"
              />
            </div>

            {/* Name in API */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Name in API
              </label>
              <input
                id="cat-name-in-api"
                type="text"
                value={form.nameInApi}
                onChange={(e) => setForm({ ...form, nameInApi: e.target.value })}
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/20 transition-all"
                placeholder="e.g. Soccer"
              />
              <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                ⊙ To fetch the odds correctly from the API use the exact name as listed in the
                &quot;Group&quot; column of the table on the Sports List in the Odds API. Ensure the name
                matches exactly for accurate data retrieval.{" "}
                <a
                  href="#"
                  onClick={(e) => e.preventDefault()}
                  className="text-[#4a3aff] underline hover:text-[#3528cc] font-semibold"
                >
                  View Sports List.
                </a>
              </p>
            </div>

            {/* Slug */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Slug <span className="text-red-500">*</span>
              </label>
              <input
                id="cat-slug"
                type="text"
                required
                value={form.slug}
                onChange={(e) =>
                  setForm({ ...form, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })
                }
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/20 transition-all"
                placeholder="e.g. football"
              />
              <p className="mt-1 text-[11px] text-slate-400">Spaces are not allowed.</p>
            </div>

            {/* Icon */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Icon
              </label>
              <input
                id="cat-icon"
                type="text"
                value={form.icon}
                onChange={(e) => setForm({ ...form, icon: e.target.value })}
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/20 transition-all"
                placeholder="e.g. ⚽ or icon class name"
              />
            </div>

            {/* Status */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Status
              </label>
              <select
                id="cat-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/20 transition-all bg-white"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="add-category-form"
            className="px-5 py-2.5 text-sm font-bold text-white bg-[#4a3aff] hover:bg-[#3528cc] rounded-lg transition-colors shadow-sm shadow-[#4a3aff]/30 active:scale-[0.98]"
          >
            Save Category
          </button>
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────
   Status Badge
────────────────────────────────────────────── */
function StatusBadge({ status }: { status: "Active" | "Inactive" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold",
        status === "Active"
          ? "bg-green-100 text-green-700"
          : "bg-slate-100 text-slate-500"
      )}
    >
      {status}
    </span>
  );
}

/* ──────────────────────────────────────────────
   Main Page
────────────────────────────────────────────── */
export default function CategoriesPage() {
  const [search, setSearch] = useState("");
  const [isFetching, setIsFetching] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);

  const handleFetch = () => {
    setIsFetching(true);
    setTimeout(() => {
      // Simulated fetch result — real data will come from backend
      setCategories([]);
      setIsFetching(false);
    }, 1200);
  };

  const filtered = categories.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.nameInApi.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      {/* Add New Modal */}
      {showModal && <AddCategoryModal onClose={() => setShowModal(false)} />}

      <div className="space-y-5">
        {/* Page Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">All Categories</h1>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Search */}
            <div className="relative flex items-center">
              <input
                id="cat-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name"
                className="border border-slate-200 rounded-lg pl-3.5 pr-10 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/20 transition-all w-44"
              />
              <button
                type="button"
                aria-label="Search"
                className="absolute right-0 top-0 bottom-0 w-10 flex items-center justify-center bg-[#4a3aff] hover:bg-[#3528cc] rounded-r-lg text-white transition-colors"
              >
                <Search className="h-4 w-4" />
              </button>
            </div>

            {/* Fetch Categories */}
            <button
              id="fetch-categories-btn"
              type="button"
              onClick={handleFetch}
              disabled={isFetching}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-all shadow-sm",
                isFetching && "opacity-75 cursor-not-allowed"
              )}
            >
              <RefreshCw className={cn("h-4 w-4 text-slate-500", isFetching && "animate-spin")} />
              {isFetching ? "Fetching..." : "Fetch Categories"}
            </button>

            {/* Add New */}
            <button
              id="add-category-btn"
              type="button"
              onClick={() => setShowModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#4a3aff] hover:bg-[#3528cc] text-white text-sm font-bold transition-colors shadow-sm shadow-[#4a3aff]/30 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              Add New
            </button>
          </div>
        </div>

        {/* Info Banner */}
        <div className="flex items-start gap-3 bg-[#e8f4fd] border border-[#b3d9f7] rounded-xl px-4 py-3.5">
          <AlertCircle className="h-4 w-4 text-[#1a7fc1] mt-0.5 shrink-0" />
          <p className="text-xs text-[#1e6fa0] leading-relaxed">
            If you update the system from an older version and have already added categories, please
            match the list with the Odds API Sports List and update the &apos;Name in API&apos; field if it
            matches.
          </p>
        </div>

        {/* Table */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-[#4a3aff]">
                  {["Name", "Name in API", "Slug", "Icon", "Leagues", "Teams", "Status", "Action"].map(
                    (col) => (
                      <th
                        key={col}
                        className="px-5 py-3.5 text-xs font-bold text-white tracking-wide whitespace-nowrap"
                      >
                        {col}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="text-center py-14 text-sm font-semibold text-slate-400"
                    >
                      Data not found
                    </td>
                  </tr>
                ) : (
                  filtered.map((cat) => (
                    <tr
                      key={cat.id}
                      className="border-t border-slate-100 hover:bg-slate-50/60 transition-colors"
                    >
                      <td className="px-5 py-4 font-semibold text-slate-900">{cat.name}</td>
                      <td className="px-5 py-4 text-slate-600">{cat.nameInApi}</td>
                      <td className="px-5 py-4 text-slate-500 font-mono text-xs">{cat.slug}</td>
                      <td className="px-5 py-4 text-lg">{cat.icon}</td>
                      <td className="px-5 py-4 text-slate-700 font-semibold">{cat.leagues}</td>
                      <td className="px-5 py-4 text-slate-700 font-semibold">{cat.teams}</td>
                      <td className="px-5 py-4">
                        <StatusBadge status={cat.status} />
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="px-3 py-1.5 text-xs font-semibold text-[#4a3aff] bg-[#eeecff] hover:bg-[#ddd9ff] rounded-lg transition-colors"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
