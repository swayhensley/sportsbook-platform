"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/* ──────────────────────────────────────────────
   Module configuration data — matches screenshots 3,4,5
────────────────────────────────────────────── */
type ConfigModule = {
  id: string;
  title: string;
  description: React.ReactNode;
  defaultEnabled: boolean;
};

const MODULES: ConfigModule[] = [
  {
    id: "bettor-registration",
    title: "Bettor Registration",
    description: "If you disable this module, no one can register on this system.",
    defaultEnabled: true,
  },
  {
    id: "force-ssl",
    title: "Force SSL",
    description: (
      <>
        By enabling <strong>Force SSL (Secure Sockets Layer)</strong> the system will force a visitor
        that he/she must have to visit in secure mode. Otherwise, the site will be loaded in secure mode.
      </>
    ),
    defaultEnabled: false,
  },
  {
    id: "agree-policy",
    title: "Agree Policy",
    description: (
      <>
        If you enable this module, that means a user must have to agree with your system&apos;s{" "}
        <a href="#" onClick={(e) => e.preventDefault()} className="text-[#4a3aff] underline font-semibold hover:text-[#3528cc]">
          policies
        </a>{" "}
        during registration.
      </>
    ),
    defaultEnabled: true,
  },
  {
    id: "force-secure-password",
    title: "Force Secure Password",
    description:
      "By enabling this module, a user must set a secure password while signing up or changing the password.",
    defaultEnabled: false,
  },
  {
    id: "kyc-verification",
    title: "KYC Verification",
    description: (
      <>
        If you enable <strong>KYC (Know Your Client)</strong> module, users must have to submit{" "}
        <a href="#" onClick={(e) => e.preventDefault()} className="text-[#4a3aff] underline font-semibold hover:text-[#3528cc]">
          the required data
        </a>
        . Otherwise, any money out transaction will be prevented by this system.
      </>
    ),
    defaultEnabled: true,
  },
  {
    id: "email-verification",
    title: "Email Verification",
    description: (
      <>
        If you enable <strong>Email Verification</strong>, users have to verify their email to access
        the dashboard. A 6-digit verification code will be sent to their email to be verified.
        <br />
        <span className="font-semibold">Note:</span> Make sure that the{" "}
        <span className="italic">Email Notification</span> module is enabled
      </>
    ),
    defaultEnabled: false,
  },
  {
    id: "email-notification",
    title: "Email Notification",
    description: (
      <>
        If you enable this module, the system will send emails to users where needed. Otherwise, no
        email will be sent.{" "}
        <span className="text-[#e67e22] font-semibold">
          So be sure before disabling this module that, the system doesn&apos;t need to send any emails.
        </span>
      </>
    ),
    defaultEnabled: true,
  },
  {
    id: "mobile-verification",
    title: "Mobile Verification",
    description: (
      <>
        If you enable <strong>Mobile Verification</strong>, users have to verify their mobile to access
        the dashboard. A 6-digit verification code will be sent to their mobile to be verified.
        <br />
        <span className="font-semibold">Note:</span> Make sure that the{" "}
        <span className="italic">SMS Notification</span> module is enabled
      </>
    ),
    defaultEnabled: false,
  },
  {
    id: "sms-notification",
    title: "SMS Notification",
    description: (
      <>
        If you enable this module, the system will send SMS to users where needed. Otherwise, no SMS
        will be sent.{" "}
        <span className="text-[#e67e22] font-semibold">
          So be sure before disabling this module that, the system doesn&apos;t need to send any SMS.
        </span>
      </>
    ),
    defaultEnabled: false,
  },
  {
    id: "push-notification",
    title: "Push Notification",
    description: (
      <>
        If you enable this module, the system will send push notifications to users. Otherwise, no push
        notification will be sent.{" "}
        <a href="#" onClick={(e) => e.preventDefault()} className="text-[#4a3aff] underline font-semibold hover:text-[#3528cc]">
          Setting here
        </a>
      </>
    ),
    defaultEnabled: false,
  },
  {
    id: "language-option",
    title: "Language Option",
    description:
      "If you enable this module, users can change the language according to their needs.",
    defaultEnabled: false,
  },
  {
    id: "referral-program",
    title: "Referral Program",
    description:
      "Here, you can enable or disable the Referral program. After disabling this, the Referral program will no longer work on this system.",
    defaultEnabled: true,
  },
];

/* ──────────────────────────────────────────────
   Toggle Button
────────────────────────────────────────────── */
function ToggleButton({
  enabled,
  onToggle,
  id,
}: {
  enabled: boolean;
  onToggle: () => void;
  id: string;
}) {
  return (
    <button
      id={`toggle-${id}`}
      type="button"
      onClick={onToggle}
      className={cn(
        "shrink-0 min-w-[88px] px-5 py-2 rounded-md text-white text-sm font-bold transition-all duration-150 active:scale-[0.97] shadow-sm",
        enabled
          ? "bg-[#22c55e] hover:bg-[#16a34a] shadow-green-200"
          : "bg-[#ef4444] hover:bg-[#dc2626] shadow-red-200"
      )}
    >
      {enabled ? "Enable" : "Disable"}
    </button>
  );
}

/* ──────────────────────────────────────────────
   Module Row
────────────────────────────────────────────── */
function ModuleRow({
  module,
  enabled,
  onToggle,
  isLast,
}: {
  module: ConfigModule;
  enabled: boolean;
  onToggle: () => void;
  isLast: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-6 py-5 px-6",
        !isLast && "border-b border-slate-100"
      )}
    >
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-slate-900 leading-tight">{module.title}</p>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed max-w-xl">{module.description}</p>
      </div>
      <ToggleButton enabled={enabled} onToggle={onToggle} id={module.id} />
    </div>
  );
}

/* ──────────────────────────────────────────────
   System Configuration Page
────────────────────────────────────────────── */
export default function SystemConfigurationPage() {
  const [states, setStates] = useState<Record<string, boolean>>(
    Object.fromEntries(MODULES.map((m) => [m.id, m.defaultEnabled]))
  );
  const [saved, setSaved] = useState(false);

  const toggle = (id: string) => {
    setSaved(false);
    setStates((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSubmit = () => {
    // Frontend only — backend integration pending
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-5">
      {/* Breadcrumb / Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">System Configuration</h1>

      {/* Modules card */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
        {MODULES.map((module, idx) => (
          <ModuleRow
            key={module.id}
            module={module}
            enabled={states[module.id] ?? false}
            onToggle={() => toggle(module.id)}
            isLast={idx === MODULES.length - 1}
          />
        ))}
      </div>

      {/* Submit button */}
      <div className="flex justify-center pt-2 pb-6">
        <button
          id="system-config-submit"
          type="button"
          onClick={handleSubmit}
          className={cn(
            "w-full max-w-md py-3.5 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
            saved
              ? "bg-[#22c55e] shadow-green-200"
              : "bg-[#4a3aff] hover:bg-[#3528cc] shadow-[#4a3aff]/30"
          )}
        >
          {saved ? "✓ Saved Successfully" : "Submit"}
        </button>
      </div>
    </div>
  );
}
