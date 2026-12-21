"use client";

import { Search, Globe, Bell, Wrench, ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { ApiResponse, AuthUser } from "@repo/shared";

export default function AdminTopBar() {
  const [profileOpen, setProfileOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    const readStoredUser = () => {
      const raw = localStorage.getItem("sportsbook_platform_user");
      if (!raw) return null;
      try {
        return JSON.parse(raw) as AuthUser;
      } catch {
        return null;
      }
    };

    const stored = readStoredUser();
    if (stored) {
      setUser(stored);
    }

    api.get<ApiResponse<AuthUser>>("/auth/me")
      .then((response) => {
        if (response.data) {
          setUser(response.data);
          localStorage.setItem("sportsbook_platform_user", JSON.stringify(response.data));
        }
      })
      .catch(() => {
        // Keep the stored user if profile refresh fails.
      });
  }, []);

  const displayName = useMemo(() => {
    const firstName = user?.profile?.firstName?.trim();
    const lastName = user?.profile?.lastName?.trim();
    const fullName = [firstName, lastName].filter(Boolean).join(" ");
    return fullName || user?.email || user?.phone || "Admin";
  }, [user]);

  const subtitle = user?.email || user?.phone || "Admin session";

  const initials = useMemo(() => {
    const source = (displayName.includes("@") ? displayName.split("@")[0] : displayName) || "Admin";
    const parts = source.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase() || "AD";
  }, [displayName]);

  return (
    <header className="sticky top-0 z-20 bg-[#0c1630] border-b border-[#1b2b4e]/30 shadow-sm">
      <div className="flex items-center justify-between gap-4 px-6 py-3">
        {/* Left: Search box */}
        <div className="relative flex items-center">
          <span className="absolute left-3 text-slate-400">
            <Search className="h-4 w-4" />
          </span>
          <input
            type="search"
            placeholder="Search here..."
            className="bg-[#121f42] border border-[#1b2c58] rounded-lg px-4 py-2 pl-9 text-xs text-slate-100 placeholder-slate-400 outline-none w-[260px] focus:border-[#4a3aff] focus:ring-1 focus:ring-[#4a3aff] transition-all"
          />
        </div>

        {/* Right: Icons and profile info */}
        <div className="flex items-center gap-5">
          {/* Globe Icon */}
          <button
            type="button"
            className="text-slate-300 hover:text-white transition-colors"
            aria-label="Language selection"
          >
            <Globe className="h-5 w-5" />
          </button>

          {/* Bell Icon with Badge */}
          <button
            type="button"
            className="relative text-slate-300 hover:text-white transition-colors"
            aria-label="Notifications"
          >
            <Bell className="h-5 w-5" />
            <span className="absolute -top-1.5 -right-1.5 bg-[#ef4444] text-white text-[9px] font-black w-4 h-4 rounded-full flex items-center justify-center border-2 border-[#0c1630]">
              5
            </span>
          </button>

          {/* Wrench / Tool Icon */}
          <button
            type="button"
            className="text-slate-300 hover:text-white transition-colors"
            aria-label="Admin tools"
          >
            <Wrench className="h-4 w-4" />
          </button>

          {/* Divider */}
          <div className="w-[1px] h-6 bg-[#1b2b4e]" />

          {/* User Profile */}
          <div
            className="relative flex items-center gap-2 cursor-pointer select-none"
            onClick={() => setProfileOpen(!profileOpen)}
          >
            {/* White circular avatar with initials */}
            <div className="w-8 h-8 rounded-full bg-white text-[#0c1630] font-black text-xs flex items-center justify-center shadow-sm uppercase tracking-tight">
              {initials}
            </div>
            
            <div className="hidden sm:flex items-center gap-1">
              <span className="max-w-[160px] truncate text-xs font-bold text-white">{displayName}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </div>

            {/* Profile Dropdown */}
            {profileOpen && (
              <div className="absolute right-0 top-10 w-48 rounded-xl bg-white border border-slate-200 py-2 shadow-lg z-50 text-slate-700 text-xs font-semibold">
                <div className="border-b border-slate-100 px-4 py-2">
                  <p className="truncate text-slate-900">Logged in as {displayName}</p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-slate-400">{subtitle}</p>
                </div>
                <button
                  type="button"
                  className="w-full text-left px-4 py-2.5 hover:bg-slate-50 transition-colors"
                >
                  My Profile
                </button>
                <button
                  type="button"
                  className="w-full text-left px-4 py-2.5 hover:bg-slate-50 transition-colors text-red-600"
                  onClick={() => {
                    localStorage.removeItem("sportsbook_platform_access_token");
                    localStorage.removeItem("sportsbook_platform_refresh_token");
                    localStorage.removeItem("sportsbook_platform_user_role");
                    localStorage.removeItem("sportsbook_platform_user");
                    document.cookie = "sportsbook_platform_admin_session=; path=/; max-age=0";
                    window.location.href = "/admin/login";
                  }}
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
