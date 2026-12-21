"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  Bell,
  Mail,
  MessageSquare,
  Smartphone,
  Check,
  Edit,
  Globe,
  Settings,
} from "lucide-react";

type NotificationTemplate = {
  id: string;
  name: string;
  subject: string;
  emailActive: boolean;
  smsActive: boolean;
  pushActive: boolean;
};

const INITIAL_TEMPLATES: NotificationTemplate[] = [
  {
    id: "nt1",
    name: "Bettor Registration",
    subject: "Welcome to Sportsbook Platform!",
    emailActive: true,
    smsActive: false,
    pushActive: true,
  },
  {
    id: "nt2",
    name: "Password Reset Code",
    subject: "Your password reset code",
    emailActive: true,
    smsActive: true,
    pushActive: false,
  },
  {
    id: "nt3",
    name: "Deposit Approved",
    subject: "Your deposit has been approved",
    emailActive: true,
    smsActive: true,
    pushActive: true,
  },
  {
    id: "nt4",
    name: "Withdrawal Approved",
    subject: "Your payout request was processed",
    emailActive: true,
    smsActive: true,
    pushActive: true,
  },
  {
    id: "nt5",
    name: "Support Ticket Response",
    subject: "New reply to your support ticket",
    emailActive: true,
    smsActive: false,
    pushActive: false,
  },
  {
    id: "nt6",
    name: "KYC Status Updated",
    subject: "Your KYC document status update",
    emailActive: true,
    smsActive: false,
    pushActive: true,
  },
];

export default function NotificationSettingsPage() {
  const [activeTab, setActiveTab] = useState<"global" | "templates">("templates");
  const [templates, setTemplates] = useState<NotificationTemplate[]>(INITIAL_TEMPLATES);
  
  // Global settings state
  const [emailFrom, setEmailFrom] = useState("noreply@sportsbook.example");
  const [senderName, setSenderName] = useState("Sportsbook Platform Admin");
  const [emailBodyTemplate, setEmailBodyTemplate] = useState(
    "Hi {{name}},\n\n{{message}}\n\nRegards,\n{{site_name}}"
  );

  const [saved, setSaved] = useState(false);

  const handleToggleChannel = (id: string, channel: "emailActive" | "smsActive" | "pushActive") => {
    setTemplates((prev) =>
      prev.map((t) => (t.id === id ? { ...t, [channel]: !t[channel] } : t))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight font-heading">
        Notification Setting
      </h1>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveTab("templates")}
          className={cn(
            "flex items-center gap-2 px-6 py-3 text-sm font-bold border-t-2 border-r border-l -mb-[1px] transition-all",
            activeTab === "templates"
              ? "bg-white text-[#4a3aff] border-t-[#4a3aff] border-r-slate-200 border-l-slate-200 border-b-white rounded-t-lg shadow-sm"
              : "bg-slate-50 text-slate-500 border-t-transparent border-r-transparent border-l-transparent hover:bg-slate-100/50"
          )}
        >
          <Bell className="h-4.5 w-4.5" />
          Notification Templates
        </button>
        <button
          onClick={() => setActiveTab("global")}
          className={cn(
            "flex items-center gap-2 px-6 py-3 text-sm font-bold border-t-2 border-r border-l -mb-[1px] transition-all",
            activeTab === "global"
              ? "bg-white text-[#4a3aff] border-t-[#4a3aff] border-r-slate-200 border-l-slate-200 border-b-white rounded-t-lg shadow-sm"
              : "bg-slate-50 text-slate-500 border-t-transparent border-r-transparent border-l-transparent hover:bg-slate-100/50"
          )}
        >
          <Settings className="h-4.5 w-4.5" />
          Global Template Settings
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {activeTab === "templates" ? (
          /* ── TEMPLATES CHANNEL LIST ── */
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                    <th className="px-6 py-4">Notification Event</th>
                    <th className="px-6 py-4">Subject</th>
                    <th className="px-6 py-4 text-center">Email</th>
                    <th className="px-6 py-4 text-center">SMS</th>
                    <th className="px-6 py-4 text-center">Push</th>
                    <th className="px-6 py-4 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {templates.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4 font-bold text-slate-900">{t.name}</td>
                      <td className="px-6 py-4 text-slate-500 italic max-w-xs truncate">{t.subject}</td>
                      
                      {/* Email Switch */}
                      <td className="px-6 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={t.emailActive}
                          onChange={() => handleToggleChannel(t.id, "emailActive")}
                          className="h-4.5 w-4.5 rounded text-[#4a3aff] focus:ring-[#4a3aff]"
                        />
                      </td>

                      {/* SMS Switch */}
                      <td className="px-6 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={t.smsActive}
                          onChange={() => handleToggleChannel(t.id, "smsActive")}
                          className="h-4.5 w-4.5 rounded text-[#4a3aff] focus:ring-[#4a3aff]"
                        />
                      </td>

                      {/* Push Switch */}
                      <td className="px-6 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={t.pushActive}
                          onChange={() => handleToggleChannel(t.id, "pushActive")}
                          className="h-4.5 w-4.5 rounded text-[#4a3aff] focus:ring-[#4a3aff]"
                        />
                      </td>

                      {/* Action */}
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          className="p-1.5 border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-50 hover:border-[#4a3aff] hover:text-[#4a3aff] transition-colors inline-flex"
                        >
                          <Edit className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* ── GLOBAL TEMPLATE CONFIGURATION ── */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            
            {/* Left Box: Senders */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <Mail className="h-4.5 w-4.5 text-[#4a3aff]" />
                Email Sender Settings
              </h3>
              
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Email Sent From</label>
                  <input
                    type="email"
                    required
                    value={emailFrom}
                    onChange={(e) => setEmailFrom(e.target.value)}
                    placeholder="noreply@site.com"
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Email Sender Name</label>
                  <input
                    type="text"
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Admin Panel"
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                  />
                </div>
              </div>
            </div>

            {/* Right Box: Layout Body Editor */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <MessageSquare className="h-4.5 w-4.5 text-[#4a3aff]" />
                Global HTML Layout
              </h3>

              <div className="space-y-3">
                <label className="text-xs font-bold text-slate-700">Layout Template</label>
                <textarea
                  rows={6}
                  value={emailBodyTemplate}
                  onChange={(e) => setEmailBodyTemplate(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl p-4 text-xs font-mono text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all resize-y"
                />
                <div className="flex items-start gap-1.5 text-[10px] text-slate-400 font-semibold leading-relaxed">
                  <Globe className="h-4 w-4 shrink-0 mt-0.5" />
                  <p>
                    Available Template Shortcodes: <span className="font-mono text-slate-600 font-bold">{"{{name}}"}</span>, <span className="font-mono text-slate-600 font-bold">{"{{message}}"}</span>, <span className="font-mono text-slate-600 font-bold">{"{{site_name}}"}</span>
                  </p>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* Submit */}
        <div className="flex justify-end pt-4 border-t border-slate-100">
          <button
            type="submit"
            className={cn(
              "w-full sm:w-64 py-3.5 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
              saved
                ? "bg-[#22c55e] shadow-green-200"
                : "bg-[#4a3aff] hover:bg-[#3528cc] shadow-[#4a3aff]/30"
            )}
          >
            {saved ? (
              <span className="flex items-center justify-center gap-1.5">
                <Check className="h-4.5 w-4.5 stroke-[3px]" />
                Saved Successfully
              </span>
            ) : (
              "Submit"
            )}
          </button>
        </div>

      </form>
    </div>
  );
}
