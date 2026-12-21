"use client";

type IconProps = {
  className?: string;
};

function Svg({ children, className }: React.PropsWithChildren<IconProps>) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function DashboardIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </Svg>
  );
}

export function UsersIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M17 20a5 5 0 0 0-10 0" />
      <circle cx="12" cy="8" r="3" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </Svg>
  );
}

export function WalletIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9Z" />
      <path d="M16 12h4" />
      <circle cx="16.5" cy="12" r="0.6" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function DepositIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M12 4v12" />
      <path d="M7 9l5-5 5 5" />
      <path d="M5 20h14" />
    </Svg>
  );
}

export function WithdrawalIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M12 20V8" />
      <path d="M7 13l5 5 5-5" />
      <path d="M5 4h14" />
    </Svg>
  );
}

export function CashflowIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M4 19V5" />
      <path d="M4 19h16" />
      <path d="M7 14l3-4 3 3 4-6" />
      <path d="M17 7h-3" />
    </Svg>
  );
}

export function ChartIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M4 19V5" />
      <path d="M4 19h16" />
      <path d="M7 15l3-3 3 2 4-6" />
    </Svg>
  );
}

export function SettingsIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M12 15.5A3.5 3.5 0 1 0 12 8a3.5 3.5 0 0 0 0 7.5Z" />
      <path d="M19.4 15a1.8 1.8 0 0 0 .36 1.98l.07.07a2.2 2.2 0 1 1-3.11 3.11l-.07-.07A1.8 1.8 0 0 0 15 19.4a1.8 1.8 0 0 0-1.1 1.66V22a2.2 2.2 0 1 1-4.4 0v-.06A1.8 1.8 0 0 0 8.4 19.4a1.8 1.8 0 0 0-1.98.36l-.07.07a2.2 2.2 0 1 1-3.11-3.11l.07-.07A1.8 1.8 0 0 0 4.6 15 1.8 1.8 0 0 0 2.94 13.9H2a2.2 2.2 0 1 1 0-4.4h.94A1.8 1.8 0 0 0 4.6 8.4a1.8 1.8 0 0 0-.36-1.98l-.07-.07a2.2 2.2 0 1 1 3.11-3.11l.07.07A1.8 1.8 0 0 0 9 4.6 1.8 1.8 0 0 0 10.1 2.94V2a2.2 2.2 0 1 1 4.4 0v.94A1.8 1.8 0 0 0 15 4.6a1.8 1.8 0 0 0 1.98-.36l.07-.07a2.2 2.2 0 1 1 3.11 3.11l-.07.07A1.8 1.8 0 0 0 19.4 9 1.8 1.8 0 0 0 21.06 10.1H22a2.2 2.2 0 1 1 0 4.4h-.94A1.8 1.8 0 0 0 19.4 15Z" />
    </Svg>
  );
}

export function BellIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M15 17H5l1.2-1.2A4 4 0 0 0 7.4 13V10a4.6 4.6 0 0 1 9.2 0v3c0 .84.34 1.65.95 2.25L19 17h-4" />
      <path d="M10 17a2 2 0 0 0 4 0" />
    </Svg>
  );
}

export function SearchIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-3.5-3.5" />
    </Svg>
  );
}

export function MoonIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M19 13a7 7 0 1 1-8-8 8 8 0 1 0 8 8Z" />
    </Svg>
  );
}

export function FilterIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M4 6h16" />
      <path d="M7 12h10" />
      <path d="M10 18h4" />
    </Svg>
  );
}

export function ChevronDownIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

export function ChevronLeftIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="m15 18-6-6 6-6" />
    </Svg>
  );
}

