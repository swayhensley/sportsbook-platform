"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Clock, Play, AlertCircle, Terminal, HelpCircle } from "lucide-react";

type CronJob = {
  id: string;
  name: string;
  command: string;
  schedule: string;
  lastRun: string;
  nextRun: string;
  status: "Active" | "Inactive";
};

const INITIAL_CRONS: CronJob[] = [
  {
    id: "c1",
    name: "Odds Auto Ingestion",
    command: "curl -s https://api.sportsbook.example/cron/odds",
    schedule: "*/5 * * * *",
    lastRun: "3 minutes ago",
    nextRun: "in 2 minutes",
    status: "Active",
  },
  {
    id: "c2",
    name: "Declare Sports Outcomes",
    command: "curl -s https://api.sportsbook.example/cron/outcomes",
    schedule: "*/2 * * * *",
    lastRun: "1 minute ago",
    nextRun: "in 1 minute",
    status: "Active",
  },
  {
    id: "c3",
    name: "Balance Reconciliation",
    command: "curl -s https://api.sportsbook.example/cron/balances",
    schedule: "0 0 * * *",
    lastRun: "2 hours ago",
    nextRun: "in 22 hours",
    status: "Active",
  },
];

export default function CronJobsPage() {
  const [crons, setCrons] = useState<CronJob[]>(INITIAL_CRONS);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [triggeredId, setTriggeredId] = useState<string | null>(null);

  const toggleStatus = (id: string) => {
    setCrons((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: c.status === "Active" ? "Inactive" : "Active" } : c))
    );
  };

  const handleTrigger = (id: string) => {
    setTriggeringId(id);
    setTimeout(() => {
      setTriggeringId(null);
      setTriggeredId(id);
      setTimeout(() => setTriggeredId(null), 2000);
    }, 1500);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Cron Jobs</h1>

      {/* Guide Banner */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 flex items-start gap-3 text-slate-600">
        <HelpCircle className="h-5 w-5 text-[#4a3aff] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">How to Setup Cron Schedulers</h4>
          <p className="text-xs leading-relaxed text-slate-500">
            For automatic sports odds updates, outcomes declaration, and system balance reconciliation, please add the following cron configuration command to your Linux crontab or cPanel cron jobs:
          </p>
          <div className="mt-3 bg-slate-950 text-slate-200 rounded-xl p-3 font-mono text-xs flex items-center justify-between border border-slate-800">
            <span className="select-all">/usr/local/bin/ea-php81 -q /home/sportsbook/public_html/artisan schedule:run &gt;&gt; /dev/null 2&gt;&amp;1</span>
            <Terminal className="h-4 w-4 text-slate-500 shrink-0" />
          </div>
        </div>
      </div>

      {/* Cron List Card */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="px-6 py-4">Job Name</th>
                <th className="px-6 py-4">API Command</th>
                <th className="px-6 py-4 text-center">Cron Format</th>
                <th className="px-6 py-4 text-center">Last Run</th>
                <th className="px-6 py-4 text-center">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {crons.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-6 py-4 font-bold text-slate-900">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4.5 w-4.5 text-[#4a3aff]" />
                      {c.name}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <code className="text-xs font-mono bg-slate-50 border border-slate-100 px-2 py-1 rounded text-slate-600 select-all">
                      {c.command}
                    </code>
                  </td>
                  <td className="px-6 py-4 text-center font-bold text-slate-700 font-mono">
                    {c.schedule}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <p className="font-semibold text-slate-600 text-xs">{c.lastRun}</p>
                    <p className="text-[10px] text-slate-400">next: {c.nextRun}</p>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <button
                      type="button"
                      onClick={() => toggleStatus(c.id)}
                      className={cn(
                        "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold transition-all border",
                        c.status === "Active"
                          ? "bg-green-50 text-green-600 border-green-200 hover:bg-green-100"
                          : "bg-red-50 text-red-600 border-red-200 hover:bg-red-100"
                      )}
                    >
                      {c.status}
                    </button>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleTrigger(c.id)}
                      disabled={triggeringId === c.id}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-bold transition-colors select-none",
                        triggeredId === c.id
                          ? "border-green-200 bg-green-50 text-green-600"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-[#4a3aff] hover:text-[#4a3aff]"
                      )}
                    >
                      {triggeringId === c.id ? (
                        <>
                          <span className="w-3.5 h-3.5 border-2 border-[#4a3aff]/30 border-t-[#4a3aff] rounded-full animate-spin" />
                          Running...
                        </>
                      ) : triggeredId === c.id ? (
                        "Success ✓"
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          Run Now
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
