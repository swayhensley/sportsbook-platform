"use client";

import { cn } from "@/lib/utils";
import { FilterIcon } from "./AdminIcons";

type MetricCardProps = {
  label: string;
  value: string;
  icon: React.ReactNode;
  gradient: string;
  accent: string;
};

export function MetricCard({ label, value, icon, gradient, accent }: MetricCardProps) {
  return (
    <article className="overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
      <div className="flex h-full min-h-[176px] flex-col justify-between p-5" style={{ backgroundImage: gradient }}>
        <div className="flex items-start justify-between gap-4">
          <h3 className="max-w-[14rem] text-[18px] font-semibold tracking-tight text-slate-900">{label}</h3>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/70 text-slate-700 shadow-sm">
            {icon}
          </span>
        </div>
        <div className="flex items-end justify-between gap-4">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/70 text-slate-700 shadow-sm">
            <span className={cn("h-5 w-5 rounded-full", accent)} />
          </div>
          <div className="text-right">
            <p className="text-4xl font-semibold tracking-tight text-slate-900">{value}</p>
          </div>
        </div>
      </div>
    </article>
  );
}

type LineChartCardProps = {
  title: string;
  subtitle: string;
  data: Array<{ label: string; value: number }>;
};

export function LineChartCard({ title, subtitle, data }: LineChartCardProps) {
  const width = 720;
  const height = 260;
  const values = data.map((item) => item.value);
  const max = Math.max(...values, 1);
  const points = data
    .map((item, index) => {
      const x = (index / Math.max(data.length - 1, 1)) * width;
      const y = height - (item.value / max) * (height - 24) - 8;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[22px] font-semibold tracking-tight text-slate-900">{title}</h3>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button className="rounded-full bg-indigo-100 px-4 py-2 text-sm font-semibold text-indigo-700">Last 7 Days</button>
          <button className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm">
            <FilterIcon className="h-4 w-4" />
            Filter
          </button>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-[260px] w-full">
        <defs>
          <linearGradient id="lineFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((tick) => {
          const y = (tick / 4) * (height - 20) + 8;
          return <line key={tick} x1="0" x2={width} y1={y} y2={y} stroke="#E2E8F0" strokeDasharray="4 6" />;
        })}
        <polyline
          fill="none"
          stroke="#4F46E5"
          strokeWidth="4"
          points={points}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon
          fill="url(#lineFill)"
          points={`0,${height} ${points} ${width},${height}`}
        />
      </svg>

      <div className="mt-3 grid grid-cols-7 gap-2 text-center text-xs font-medium text-slate-500">
        {data.map((item) => (
          <div key={item.label}>{item.label}</div>
        ))}
      </div>
    </section>
  );
}

type DonutCardProps = {
  title: string;
  value: string;
  legend: Array<{ label: string; color: string }>;
};

export function DonutCard({ title, value, legend }: DonutCardProps) {
  return (
    <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h3 className="text-[22px] font-semibold tracking-tight text-slate-900">{title}</h3>
          <p className="mt-1 text-sm text-slate-500">Month deposit and withdrawal balance</p>
        </div>
      </div>

      <div className="mx-auto grid h-56 w-56 place-items-center rounded-full" style={{ background: `conic-gradient(${legend[0]?.color ?? "#22c55e"} 0 72%, ${legend[1]?.color ?? "#60a5fa"} 72% 100%)` }}>
        <div className="grid h-40 w-40 place-items-center rounded-full bg-white shadow-inner">
          <div className="text-center">
            <p className="text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
            <p className="mt-1 text-sm text-slate-500">Net Amount</p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-sm text-slate-600">
        {legend.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </section>
  );
}
