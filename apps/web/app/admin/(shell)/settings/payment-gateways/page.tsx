"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  CreditCard,
  FolderOpen,
  ArrowLeft,
  Upload,
  Edit,
  EyeOff,
  Eye,
  Plus,
  Trash2,
  AlertCircle,
  Check,
} from "lucide-react";

type Gateway = {
  id: string;
  name: string;
  count1: number;
  count2: number;
  status: "Enabled" | "Disabled";
  logo: string;
  fields: { label: string; key: string; required: boolean; placeholder: string }[];
};

const AUTOMATIC_GATEWAYS: Gateway[] = [
  {
    id: "checkout",
    name: "Checkout",
    count1: 10,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1563013544-824ae1d704d3?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "Public Key", key: "public_key", required: true, placeholder: "pk_test_..." },
      { label: "Secret Key", key: "secret_key", required: true, placeholder: "sk_test_..." },
    ],
  },
  {
    id: "coinbase",
    name: "Coinbase Commerce",
    count1: 166,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1621761191319-c6fb62004040?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "API Key", key: "api_key", required: true, placeholder: "Coinbase Commerce API Key" },
      { label: "Shared Secret", key: "shared_secret", required: true, placeholder: "Webhook shared secret" },
    ],
  },
  {
    id: "coingate",
    name: "Coingate",
    count1: 2,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1622630998477-20aa696ecb05?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "API Token", key: "api_token", required: true, placeholder: "Coingate API V2 Credentials" },
      { label: "Environment", key: "env", required: true, placeholder: "sandbox or live" },
    ],
  },
  {
    id: "coinpayments",
    name: "CoinPayments",
    count1: 88,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "Merchant ID", key: "merchant_id", required: true, placeholder: "CoinPayments Merchant ID" },
      { label: "Public Key", key: "public_key", required: true, placeholder: "CoinPayments Public Key" },
      { label: "Private Key", key: "private_key", required: true, placeholder: "CoinPayments Private Key" },
    ],
  },
  {
    id: "coinpayments-fiat",
    name: "CoinPayments Fiat",
    count1: 22,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1601597111158-2fceff270190?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "Merchant ID", key: "merchant_id", required: true, placeholder: "Merchant ID" },
      { label: "Secret Key", key: "secret_key", required: true, placeholder: "Fiat Callback Secret" },
    ],
  },
  {
    id: "flutterwave",
    name: "Flutterwave",
    count1: 25,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1559526324-4b87b5e36e44?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "Public Key", key: "public_key", required: true, placeholder: "FLWPUBK_TEST-..." },
      { label: "Secret Key", key: "secret_key", required: true, placeholder: "FLWSECK_TEST-..." },
      { label: "Encryption Key", key: "encryption_key", required: true, placeholder: "FLWSECK_TEST_ENCRYPT-..." },
    ],
  },
  {
    id: "instamojo",
    name: "Instamojo",
    count1: 1,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "Client ID", key: "client_id", required: true, placeholder: "Instamojo Client ID" },
      { label: "Client Secret", key: "client_secret", required: true, placeholder: "Instamojo Client Secret" },
    ],
  },
  {
    id: "mercado-pago",
    name: "Mercado Pago",
    count1: 11,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "Public Key", key: "public_key", required: true, placeholder: "APP_USR-..." },
      { label: "Access Token", key: "access_token", required: true, placeholder: "TEST-..." },
    ],
  },
  {
    id: "mollie",
    name: "Mollie",
    count1: 30,
    count2: 0,
    status: "Enabled",
    logo: "https://images.unsplash.com/photo-1518546305927-5a555bb7020d?w=80&auto=format&fit=crop&q=60",
    fields: [
      { label: "API Key", key: "api_key", required: true, placeholder: "live_... or test_..." },
    ],
  },
];

const CURRENCIES = ["KES", "USD", "EUR", "GBP", "UGX", "TZS", "GHS", "NGN"];

export default function PaymentGatewaysPage() {
  const [activeTab, setActiveTab] = useState<"automatic" | "manual">("automatic");
  const [editingGateway, setEditingGateway] = useState<Gateway | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState("KES");
  const [saved, setSaved] = useState(false);
  const [gateways, setGateways] = useState<Gateway[]>(AUTOMATIC_GATEWAYS);

  // Dynamic currency-specific rates/limits added by users
  const [currencySettings, setCurrencySettings] = useState<
    Array<{ currency: string; rate: number; minLimit: number; maxLimit: number }>
  >([
    { currency: "KES", rate: 1, minLimit: 10, maxLimit: 100000 },
  ]);

  const toggleStatus = (id: string) => {
    setGateways((prev) =>
      prev.map((g) =>
        g.id === id
          ? { ...g, status: g.status === "Enabled" ? "Disabled" : "Enabled" }
          : g
      )
    );
  };

  const handleAddCurrency = () => {
    if (currencySettings.some((c) => c.currency === selectedCurrency)) {
      alert("Currency settings already configured.");
      return;
    }
    setCurrencySettings((prev) => [
      ...prev,
      { currency: selectedCurrency, rate: 1, minLimit: 100, maxLimit: 50000 },
    ]);
  };

  const handleRemoveCurrency = (currency: string) => {
    setCurrencySettings((prev) => prev.filter((c) => c.currency !== currency));
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      setEditingGateway(null);
    }, 2000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      
      {/* Tabs at the very top (as shown in screenshots) */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => {
            setActiveTab("automatic");
            setEditingGateway(null);
          }}
          className={cn(
            "flex items-center gap-2 px-6 py-3.5 text-sm font-bold border-t-2 border-r border-l -mb-[1px] transition-all",
            activeTab === "automatic"
              ? "bg-white text-[#4a3aff] border-t-[#4a3aff] border-r-slate-200 border-l-slate-200 border-b-white rounded-t-lg shadow-sm"
              : "bg-slate-50 text-slate-500 border-t-transparent border-r-transparent border-l-transparent hover:bg-slate-100/50"
          )}
        >
          <CreditCard className="h-4.5 w-4.5" />
          Automatic Gateway
        </button>
        <button
          onClick={() => {
            setActiveTab("manual");
            setEditingGateway(null);
          }}
          className={cn(
            "flex items-center gap-2 px-6 py-3.5 text-sm font-bold border-t-2 border-r border-l -mb-[1px] transition-all",
            activeTab === "manual"
              ? "bg-white text-[#4a3aff] border-t-[#4a3aff] border-r-slate-200 border-l-slate-200 border-b-white rounded-t-lg shadow-sm"
              : "bg-slate-50 text-slate-500 border-t-transparent border-r-transparent border-l-transparent hover:bg-slate-100/50"
          )}
        >
          <FolderOpen className="h-4.5 w-4.5" />
          Manual Gateway
        </button>
      </div>

      {!editingGateway ? (
        /* ── LIST VIEW ── */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {activeTab === "automatic" ? "Automatic Payment Gateways" : "Manual Payment Gateways"}
            </h1>
            {activeTab === "manual" && (
              <button
                type="button"
                className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-2 transition-all shadow-md active:scale-95"
              >
                <Plus className="h-4 w-4" />
                Add New Manual Gateway
              </button>
            )}
          </div>

          {activeTab === "automatic" ? (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                      <th className="px-6 py-4">Gateway</th>
                      <th className="px-6 py-4 text-center">Supported Currencies</th>
                      <th className="px-6 py-4 text-center">Total Txns</th>
                      <th className="px-6 py-4 text-center">Status</th>
                      <th className="px-6 py-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {gateways.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-6 py-4 font-bold text-slate-900">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                              <img
                                src={g.logo}
                                alt={g.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <span>{g.name}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-center font-semibold text-slate-600">
                          {g.count1}
                        </td>
                        <td className="px-6 py-4 text-center font-semibold text-slate-600">
                          {g.count2}
                        </td>
                        <td className="px-6 py-4 text-center">
                          <span
                            className={cn(
                              "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold",
                              g.status === "Enabled"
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
                              onClick={() => setEditingGateway(g)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 hover:border-[#4a3aff] hover:text-[#4a3aff] transition-colors"
                            >
                              <Edit className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleStatus(g.id)}
                              className={cn(
                                "inline-flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-bold transition-colors",
                                g.status === "Enabled"
                                  ? "border-red-100 text-red-600 bg-red-50/50 hover:bg-red-50 hover:border-red-300"
                                  : "border-green-100 text-green-600 bg-green-50/50 hover:bg-green-50 hover:border-green-300"
                              )}
                            >
                              {g.status === "Enabled" ? (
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
          ) : (
            /* Manual Gateways Placeholder */
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-3">
              <FolderOpen className="h-12 w-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">No Manual Gateway Setup</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                You can create manual payment gateways (e.g. Bank Transfer, Paybill, Mobile Money) to receive deposits from clients.
              </p>
            </div>
          )}
        </div>
      ) : (
        /* ── DETAIL/EDIT VIEW ── */
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Update Gateway</h1>
            <button
              type="button"
              onClick={() => setEditingGateway(null)}
              className="inline-flex items-center gap-2 px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 rounded-xl text-sm font-bold text-slate-700 transition-all shadow-sm active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            
            {/* Left side Card: Gateway Logo and Status info */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4 text-center">
              <h2 className="text-sm font-bold text-slate-900 text-left border-b border-slate-100 pb-3">
                {editingGateway.name}
              </h2>
              <div className="relative group border border-slate-100 rounded-2xl overflow-hidden bg-slate-50 flex flex-col items-center justify-center p-6 min-h-[180px]">
                <img
                  src={editingGateway.logo}
                  alt={editingGateway.name}
                  className="w-24 h-24 object-contain"
                />
                <button
                  type="button"
                  className="absolute bottom-3 right-3 w-8 h-8 rounded-full bg-[#4a3aff] text-white flex items-center justify-center shadow-md hover:bg-[#3528cc] transition-all"
                >
                  <Upload className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-500 text-left">
                Supported Files: <span className="font-semibold text-slate-700">.png, .jpg, .jpeg.</span>
              </p>
            </div>

            {/* Right side Card: Keys and Currencies Configuration */}
            <div className="lg:col-span-8 space-y-6">
              
              {/* API settings */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3">
                  Global Setting for {editingGateway.name}
                </h2>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {editingGateway.fields.map((f) => (
                    <div key={f.key} className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">
                        {f.label} {f.required && <span className="text-red-500">*</span>}
                      </label>
                      <input
                        type="password"
                        placeholder={f.placeholder}
                        className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all font-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Currencies Setting Area */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <h2 className="text-sm font-bold text-slate-900">
                    Currency Rates & Limits
                  </h2>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedCurrency}
                      onChange={(e) => setSelectedCurrency(e.target.value)}
                      className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-[#4a3aff] bg-white font-semibold"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddCurrency}
                      className="bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold px-4 py-2 rounded-lg flex items-center gap-1.5 transition-all shadow-sm"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add new
                    </button>
                  </div>
                </div>

                {currencySettings.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase tracking-wider">
                          <th className="px-4 py-2.5">Currency</th>
                          <th className="px-4 py-2.5">Conversion Rate (1 KES)</th>
                          <th className="px-4 py-2.5">Min deposit</th>
                          <th className="px-4 py-2.5">Max deposit</th>
                          <th className="px-4 py-2.5 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {currencySettings.map((c, i) => (
                          <tr key={c.currency} className="hover:bg-slate-50/20">
                            <td className="px-4 py-3 font-bold text-slate-900">{c.currency}</td>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                defaultValue={c.rate}
                                className="w-24 border border-slate-200 rounded-lg px-2.5 py-1 text-xs outline-none focus:border-[#4a3aff]"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                defaultValue={c.minLimit}
                                className="w-28 border border-slate-200 rounded-lg px-2.5 py-1 text-xs outline-none focus:border-[#4a3aff]"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                defaultValue={c.maxLimit}
                                className="w-32 border border-slate-200 rounded-lg px-2.5 py-1 text-xs outline-none focus:border-[#4a3aff]"
                              />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveCurrency(c.currency)}
                                className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors inline-flex"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-400 font-medium">
                    No currencies configured. Click &quot;Add new&quot; to setup currency-specific options.
                  </div>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleSave}
                  className={cn(
                    "w-full sm:w-60 py-3.5 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
                    saved
                      ? "bg-[#22c55e] shadow-green-200"
                      : "bg-[#4a3aff] hover:bg-[#3528cc] shadow-[#4a3aff]/30"
                  )}
                >
                  {saved ? (
                    <span className="flex items-center justify-center gap-1.5">
                      <Check className="h-4 w-4 stroke-[3px]" />
                      Saved Successfully
                    </span>
                  ) : (
                    "Submit"
                  )}
                </button>
              </div>

            </div>

          </div>
        </div>
      )}

    </div>
  );
}
