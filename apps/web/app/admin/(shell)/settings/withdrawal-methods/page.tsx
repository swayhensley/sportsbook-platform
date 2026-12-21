"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Landmark, Plus, Edit, Eye, EyeOff, Check, ArrowLeft, Trash2 } from "lucide-react";

type Method = {
  id: string;
  name: string;
  currency: string;
  minLimit: number;
  maxLimit: number;
  chargeFixed: number;
  chargePercent: number;
  processingTime: string;
  status: "Active" | "Inactive";
};

const INITIAL_METHODS: Method[] = [
  {
    id: "m1",
    name: "M-Pesa Payout",
    currency: "KES",
    minLimit: 50,
    maxLimit: 150000,
    chargeFixed: 15,
    chargePercent: 0,
    processingTime: "Instant",
    status: "Active",
  },
  {
    id: "m2",
    name: "Bank Transfer",
    currency: "KES",
    minLimit: 500,
    maxLimit: 1000000,
    chargeFixed: 100,
    chargePercent: 1.2,
    processingTime: "1-2 Business Days",
    status: "Active",
  },
];

export default function WithdrawalMethodsPage() {
  const [methods, setMethods] = useState<Method[]>(INITIAL_METHODS);
  const [editingMethod, setEditingMethod] = useState<Method | null>(null);
  const [saved, setSaved] = useState(false);

  const toggleStatus = (id: string) => {
    setMethods((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, status: m.status === "Active" ? "Inactive" : "Active" } : m
      )
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      setEditingMethod(null);
    }, 2000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {!editingMethod ? (
        /* ── LIST VIEW ── */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Withdrawal Methods</h1>
            <button
              onClick={() =>
                setEditingMethod({
                  id: "new",
                  name: "",
                  currency: "KES",
                  minLimit: 100,
                  maxLimit: 50000,
                  chargeFixed: 0,
                  chargePercent: 0,
                  processingTime: "Instant",
                  status: "Active",
                })
              }
              className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-2 transition-all shadow-md active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Add Method
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  <th className="px-6 py-4">Method Name</th>
                  <th className="px-6 py-4">Currency</th>
                  <th className="px-6 py-4 text-center">Limits</th>
                  <th className="px-6 py-4 text-center">Charge</th>
                  <th className="px-6 py-4 text-center">Processing Time</th>
                  <th className="px-6 py-4 text-center">Status</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {methods.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4 font-bold text-slate-900 flex items-center gap-2.5">
                      <Landmark className="h-4.5 w-4.5 text-[#4a3aff]" />
                      {m.name}
                    </td>
                    <td className="px-6 py-4 font-semibold text-slate-600">{m.currency}</td>
                    <td className="px-6 py-4 text-center font-semibold text-slate-600">
                      {m.minLimit.toLocaleString()} - {m.maxLimit.toLocaleString()} {m.currency}
                    </td>
                    <td className="px-6 py-4 text-center font-semibold text-slate-600">
                      {m.chargeFixed > 0 && `${m.chargeFixed} KES`}
                      {m.chargeFixed > 0 && m.chargePercent > 0 && " + "}
                      {m.chargePercent > 0 && `${m.chargePercent}%`}
                      {m.chargeFixed === 0 && m.chargePercent === 0 && "Free"}
                    </td>
                    <td className="px-6 py-4 text-center text-xs font-bold text-slate-500">
                      {m.processingTime}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span
                        className={cn(
                          "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold",
                          m.status === "Active"
                            ? "bg-green-50 text-green-600 border border-green-200"
                            : "bg-red-50 text-red-600 border border-red-200"
                        )}
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingMethod(m)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 hover:border-[#4a3aff] hover:text-[#4a3aff] transition-colors"
                        >
                          <Edit className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(m.id)}
                          className={cn(
                            "inline-flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-bold transition-colors",
                            m.status === "Active"
                              ? "border-red-100 text-red-600 bg-red-50/50 hover:bg-red-50 hover:border-red-300"
                              : "border-green-100 text-green-600 bg-green-50/50 hover:bg-green-50 hover:border-green-300"
                          )}
                        >
                          {m.status === "Active" ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ── EDIT METHOD VIEW ── */
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {editingMethod.id === "new" ? "Add Withdrawal Method" : "Update Withdrawal Method"}
            </h1>
            <button
              type="button"
              onClick={() => setEditingMethod(null)}
              className="inline-flex items-center gap-2 px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 rounded-xl text-sm font-bold text-slate-700 transition-all shadow-sm active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          </div>

          <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Method Name *</label>
                <input
                  type="text"
                  required
                  defaultValue={editingMethod.name}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-[#4a3aff]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Currency</label>
                <input
                  type="text"
                  required
                  defaultValue={editingMethod.currency}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-[#4a3aff]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Minimum Limit ({editingMethod.currency})</label>
                <input
                  type="number"
                  required
                  defaultValue={editingMethod.minLimit}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-[#4a3aff]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Maximum Limit ({editingMethod.currency})</label>
                <input
                  type="number"
                  required
                  defaultValue={editingMethod.maxLimit}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-[#4a3aff]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Fixed Charge ({editingMethod.currency})</label>
                <input
                  type="number"
                  required
                  defaultValue={editingMethod.chargeFixed}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-[#4a3aff]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Percent Charge (%)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  defaultValue={editingMethod.chargePercent}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-[#4a3aff]"
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <label className="text-xs font-bold text-slate-700">Instruction for Bettor</label>
                <textarea
                  rows={4}
                  placeholder="Provide detailed instruction on how Bettors will request withdrawals."
                  className="w-full border border-slate-200 rounded-xl p-4 text-xs text-slate-800 outline-none focus:border-[#4a3aff]"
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
                {saved ? "✓ Saved Successfully" : "Save Method"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
