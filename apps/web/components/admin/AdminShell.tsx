"use client";

import AdminSidebar from "./AdminSidebar";
import AdminTopBar from "./AdminTopBar";

type AdminShellProps = {
  children: React.ReactNode;
};

export default function AdminShell({ children }: AdminShellProps) {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <div className="flex min-h-dvh">
        <AdminSidebar />
        <div className="min-w-0 flex-1">
          <AdminTopBar />
          <main className="px-4 py-5 sm:px-6 xl:px-8">{children}</main>
        </div>
      </div>
    </div>
  );
}

