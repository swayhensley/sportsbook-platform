"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { ScanFace, Plus, Trash2, Check, AlertCircle } from "lucide-react";

type KYCField = {
  id: string;
  name: string;
  type: "text" | "file" | "textarea" | "select";
  isRequired: boolean;
};

const INITIAL_FIELDS: KYCField[] = [
  { id: "kf1", name: "National Identity Number (ID)", type: "text", isRequired: true },
  { id: "kf2", name: "National ID Card Front Image", type: "file", isRequired: true },
  { id: "kf3", name: "National ID Card Back Image", type: "file", isRequired: true },
  { id: "kf4", name: "Selfie holding ID Card", type: "file", isRequired: false },
];

export default function KYCSettingPage() {
  const [kycRequired, setKycRequired] = useState(true);
  const [fields, setFields] = useState<KYCField[]>(INITIAL_FIELDS);
  const [saved, setSaved] = useState(false);

  // New Field State
  const [fieldName, setFieldName] = useState("");
  const [fieldType, setFieldType] = useState<KYCField["type"]>("text");
  const [fieldRequired, setFieldRequired] = useState(true);

  const handleAddField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fieldName) return;

    const newField: KYCField = {
      id: `kf-${Date.now()}`,
      name: fieldName,
      type: fieldType,
      isRequired: fieldRequired,
    };

    setFields((prev) => [...prev, newField]);
    setFieldName("");
  };

  const handleRemoveField = (id: string) => {
    setFields((prev) => prev.filter((f) => f.id !== id));
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">KYC Setting</h1>

      {/* Main card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-6">
        
        {/* Toggle Module */}
        <div className="space-y-2 pb-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ScanFace className="h-4.5 w-4.5 text-[#4a3aff]" />
              KYC Verification Module
            </h3>
            <p className="text-xs text-slate-500 max-w-md mt-1">
              If enabled, bettors must submit verification documents before they can withdraw any funds.
            </p>
          </div>
          
          <button
            type="button"
            onClick={() => setKycRequired(!kycRequired)}
            className={cn(
              "w-32 py-2 rounded-lg text-white font-bold text-xs tracking-wide transition-all",
              kycRequired ? "bg-[#22c55e] hover:bg-[#16a34a]" : "bg-[#ef4444] hover:bg-[#dc2626]"
            )}
          >
            {kycRequired ? "Required" : "Optional"}
          </button>
        </div>

        {/* Builder Area */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left: Fields List */}
          <div className="lg:col-span-7 space-y-4">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Verification Requirements Schema
            </h4>

            {fields.length > 0 ? (
              <div className="space-y-3">
                {fields.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">{f.name}</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Type: <span className="font-semibold uppercase">{f.type}</span> |{" "}
                        {f.isRequired ? (
                          <span className="text-red-500 font-semibold">Required</span>
                        ) : (
                          <span className="text-slate-400 font-semibold">Optional</span>
                        )}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveField(f.id)}
                      className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-400 font-semibold">
                No KYC verification fields configured. Bettors won&apos;t have to submit any details.
              </div>
            )}
          </div>

          {/* Right: Add new field form */}
          <div className="lg:col-span-5 bg-slate-50/50 border border-slate-100 rounded-2xl p-5 space-y-4 h-fit">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b border-slate-200/60 pb-2">
              Add Custom Form Field
            </h4>

            <form onSubmit={handleAddField} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600">Field Label</label>
                <input
                  type="text"
                  required
                  value={fieldName}
                  onChange={(e) => setFieldName(e.target.value)}
                  placeholder="e.g. Utility Bill upload"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#4a3aff] bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">Input Type</label>
                  <select
                    value={fieldType}
                    onChange={(e) => setFieldType(e.target.value as KYCField["type"])}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none bg-white"
                  >
                    <option value="text">Text Box</option>
                    <option value="file">File Upload</option>
                    <option value="textarea">Text Area</option>
                    <option value="select">Dropdown Menu</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">Is Required?</label>
                  <select
                    value={fieldRequired ? "yes" : "no"}
                    onChange={(e) => setFieldRequired(e.target.value === "yes")}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none bg-white"
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold py-2.5 rounded-lg tracking-wider uppercase transition-all shadow-sm active:scale-95"
              >
                Add Field Schema
              </button>
            </form>
          </div>

        </div>

        {/* Submit */}
        <div className="flex justify-end pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={handleSave}
            className={cn(
              "w-full sm:w-64 py-3.5 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
              saved
                ? "bg-[#22c55e] shadow-green-200"
                : "bg-[#4a3aff] hover:bg-[#3528cc] shadow-[#4a3aff]/30"
            )}
          >
            {saved ? "✓ Saved Successfully" : "Submit Configuration"}
          </button>
        </div>

      </div>
    </div>
  );
}
