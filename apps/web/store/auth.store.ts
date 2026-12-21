import { create } from "zustand";
import { api } from "@/lib/api";
import type { AuthUser, WalletBalance, ApiResponse } from "@repo/shared";
import { walletBalanceSchema } from "@/lib/schemas/bonus";

interface AuthState {
  user: AuthUser | null;
  balance: WalletBalance | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  initialize: () => void;
  login: (user: AuthUser) => void;
  logout: () => void;
  syncBalance: () => Promise<void>;
  syncProfile: () => Promise<void>;
}

// Access/refresh JWTs are NEVER stored here or in localStorage — they live in
// HttpOnly cookies set by the API. Only display state (user, balance) is cached
// for instant paint; the cookie session is the source of truth.
export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  balance: null,
  isAuthenticated: false,
  isLoading: true,

  initialize: () => {
    if (typeof window === "undefined") return;
    const userStr = localStorage.getItem("sportsbook_platform_user");
    const balanceStr = localStorage.getItem("sportsbook_platform_balance");

    // Optimistic paint from cache, then verify the cookie session in the
    // background. syncProfile/syncBalance run silently so an expired/absent
    // session on a public page never bounces the user to login.
    if (userStr) {
      try {
        set({
          user: JSON.parse(userStr),
          balance: balanceStr ? JSON.parse(balanceStr) : null,
          isAuthenticated: true,
        });
      } catch {
        localStorage.removeItem("sportsbook_platform_user");
        localStorage.removeItem("sportsbook_platform_balance");
      }
    }

    get().syncProfile().catch(() => {});
    get().syncBalance().catch(() => {});
    set({ isLoading: false });
  },

  login: (user) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("sportsbook_platform_user", JSON.stringify(user));
    }
    set({ user, isAuthenticated: true, isLoading: false });
    get().syncBalance().catch(() => {});
  },

  logout: () => {
    // Best-effort server-side session revocation + cookie clear.
    api.post("/auth/logout").catch(() => {});
    if (typeof window !== "undefined") {
      document.cookie = "sportsbook_platform_admin_session=; path=/; max-age=0";
      localStorage.removeItem("sportsbook_platform_user");
      localStorage.removeItem("sportsbook_platform_balance");
    }
    set({
      user: null,
      balance: null,
      isAuthenticated: false,
    });
  },

  syncBalance: async () => {
    try {
      const res = await api.get<ApiResponse<WalletBalance>>("/wallets/balance", undefined, {
        silentAuth: true,
      });
      if (res && res.data) {
        // Validate the balance shape at the boundary — a drift (e.g. a missing
        // bonusAmount) fails here, loudly, instead of rendering NaN downstream.
        const parsed = walletBalanceSchema.safeParse(res.data);
        if (!parsed.success) {
          console.error("Wallet balance failed schema validation:", parsed.error);
          return;
        }
        if (typeof window !== "undefined") {
          localStorage.setItem("sportsbook_platform_balance", JSON.stringify(parsed.data));
        }
        set({ balance: parsed.data, isAuthenticated: true });
      }
    } catch (error) {
      if ((error as { status?: number }).status === 401) {
        // Cookie session is gone — clear local state quietly.
        get().logout();
      } else {
        console.error("Failed to sync wallet balance:", error);
      }
    }
  },

  syncProfile: async () => {
    try {
      const res = await api.get<ApiResponse<AuthUser>>("/auth/me", undefined, { silentAuth: true });
      if (res && res.data) {
        if (typeof window !== "undefined") {
          localStorage.setItem("sportsbook_platform_user", JSON.stringify(res.data));
        }
        set({ user: res.data, isAuthenticated: true });
      }
    } catch (error) {
      if ((error as { status?: number }).status === 401) {
        get().logout();
      } else {
        console.error("Failed to sync user profile:", error);
      }
    }
  },
}));
