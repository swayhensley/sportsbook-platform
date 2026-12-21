"use client";

import { cn } from "@/lib/utils";

const PAYMENT_METHODS = [
  { name: "M-Pesa", display: "M-PESA" },
];

export default function PaymentStrip() {
  return (
    <section className="mb-8 py-4 border-y border-border-subtle">
      <div className="flex items-center gap-6 overflow-x-auto scrollbar-hidden px-2">
        <span className="text-xs font-medium text-text-muted uppercase tracking-wider whitespace-nowrap">
          Payment Methods
        </span>

        <div className="w-px h-6 bg-border" />

        {PAYMENT_METHODS.map((method, idx) => (
          <div key={method.name} className="flex items-center gap-6">
            <span
              className={cn(
                "text-sm font-semibold whitespace-nowrap",
                "text-text-muted opacity-50 hover:opacity-100",
                "transition-opacity duration-normal cursor-default"
              )}
              title={method.name}
            >
              {method.display}
            </span>

            {idx < PAYMENT_METHODS.length - 1 && (
              <div className="w-px h-4 bg-border" />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
