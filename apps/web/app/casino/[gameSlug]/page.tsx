"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/store/auth.store";
import { api } from "@/lib/api";
import { ArrowLeft, RefreshCw, Volume2, VolumeX, Maximize2, ShieldAlert, Loader2 } from "lucide-react";
import type { ApiResponse, CasinoGameItem, GameLaunchResponse } from "@repo/shared";
import { ROUTES } from "@/lib/constants";
import TopBar from "@/components/layout/TopBar";

export default function GameLaunchPage() {
  const params = useParams();
  const router = useRouter();
  const gameSlug = params.gameSlug as string;

  const { isAuthenticated, isLoading: authLoading, balance, syncBalance } = useAuthStore();
  const [game, setGame] = useState<CasinoGameItem | null>(null);
  const [launchUrl, setLaunchUrl] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loadingGame, setLoadingGame] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  
  // Palace-specific states
  const [isEndingSession, setIsEndingSession] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);

  // 1. Fetch game profile first
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setLoadingGame(false);
      return;
    }

    async function fetchGameProfile() {
      try {
        setLoadingGame(true);
        setErrorMsg(null);

        // Fetch game details
        const detailsRes = await api.get<ApiResponse<CasinoGameItem>>(`/games/${gameSlug}`);
        const gameData = detailsRes.data;
        setGame(gameData);

        // Launch immediately
        await launchGameSession();
      } catch (err: any) {
        console.error("Game details fetch error:", err);
        setErrorMsg(err.message || "Failed to load game details. Please try again.");
        setLoadingGame(false);
      }
    }

    fetchGameProfile();
  }, [gameSlug, isAuthenticated, authLoading]);

  // Launch session function
  const launchGameSession = async () => {
    setIsLaunching(true);
    setErrorMsg(null);
    try {
      const launchRes = await api.post<ApiResponse<GameLaunchResponse>>(`/games/${gameSlug}/launch`);
      setLaunchUrl(launchRes.data.launchUrl);
      if (launchRes.data.sessionId) {
        setSessionId(launchRes.data.sessionId);
      }
      await syncBalance();
    } catch (err: any) {
      console.error("Game launch error:", err);
      setErrorMsg(err.message || "Failed to start game session. Please try again.");
    } finally {
      setIsLaunching(false);
      setLoadingGame(false);
    }
  };

  // End Palace session on back/exit
  const handleBack = async () => {
    if (sessionId) {
      setIsEndingSession(true);
      try {
        await api.post(`/games/sessions/${sessionId}/end`);
        await syncBalance();
      } catch (err) {
        console.error("Failed to end session on back click:", err);
      } finally {
        setIsEndingSession(false);
      }
    }
    router.push(ROUTES.CASINO);
  };

  // Auto end session on component unmount
  useEffect(() => {
    return () => {
      if (sessionId) {
        // Use fire-and-forget API call on unmount
        api.post(`/games/sessions/${sessionId}/end`).catch((err) => {
          console.error("Failed to end session on unmount:", err);
        });
      }
    };
  }, [sessionId]);

  // Balance polling every 10 seconds
  useEffect(() => {
    if (!launchUrl) return;

    const interval = setInterval(() => {
      syncBalance().catch(() => {});
    }, 10000);

    return () => clearInterval(interval);
  }, [launchUrl, syncBalance]);

  // Handle iframe reload
  const handleReload = () => {
    if (launchUrl) {
      const iframe = document.getElementById("game-iframe") as HTMLIFrameElement;
      if (iframe) {
        iframe.src = launchUrl;
      }
      syncBalance().catch(() => {});
    }
  };

  // If auth is still checking
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#07070B] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-xs text-text-muted">Loading player session...</p>
        </div>
      </div>
    );
  }

  // If user is guest (gated view)
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#07070B] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center mb-6">
          <span className="text-3xl text-primary">🔒</span>
        </div>
        <h1 className="text-xl font-heading font-semibold text-text mb-2">Authentication Required</h1>
        <p className="text-xs text-text-muted max-w-sm mb-6">
          You need to be logged in to play Sportsbook Platform Casino games. Register or log in to play with KES cash wallet.
        </p>
        <div className="flex items-center gap-3">
          <Link href={ROUTES.LOGIN} className="btn-primary px-6 py-2 rounded-full font-semibold text-xs text-white bg-orange hover:bg-orange-light">
            Log In
          </Link>
          <Link href={ROUTES.REGISTER} className="btn-ghost px-6 py-2 rounded-full font-semibold text-xs text-text border border-border-subtle hover:border-text">
            Register Account
          </Link>
        </div>
      </div>
    );
  }

  // Ending session loader state
  if (isEndingSession) {
    return (
      <div className="min-h-screen bg-[#07070B] flex flex-col items-center justify-center p-6 text-center">
        <Loader2 size={48} className="text-primary animate-spin mb-4" />
        <h2 className="text-lg font-heading font-semibold text-text mb-2">Closing Game Session...</h2>
        <p className="text-xs text-text-muted max-w-sm">
          Please wait while your game session is securely closed.
        </p>
      </div>
    );
  }

  // If currently launching / loading details
  if (loadingGame) {
    return (
      <div className="min-h-screen bg-[#07070B] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-full border-2 border-primary border-t-transparent animate-spin mb-2" />
          <h2 className="text-sm font-semibold text-text">Contacting game provider...</h2>
          <p className="text-xs text-text-muted">Resolving secure play session token</p>
        </div>
      </div>
    );
  }

  // If launch failed
  if (errorMsg) {
    const isBalanceError = errorMsg.toLowerCase().includes("balance") || errorMsg.toLowerCase().includes("fund");
    return (
      <div className="min-h-screen bg-[#07070B] flex flex-col items-center justify-center p-6 text-center">
        <ShieldAlert size={48} className="text-orange mb-4" />
        <h2 className="text-lg font-heading font-semibold text-text mb-2">Unable to Launch Game</h2>
        <p className="text-xs text-text-muted max-w-sm mb-6">
          {errorMsg}
        </p>
        <div className="flex gap-3">
          {isBalanceError ? (
            <Link
              href="/deposit"
              className="btn-primary px-6 py-2 rounded-full font-semibold text-xs text-black bg-yellow-500 hover:bg-yellow-600 flex items-center justify-center"
            >
              Deposit Funds
            </Link>
          ) : (
            <button
              onClick={launchGameSession}
              className="btn-primary px-6 py-2 rounded-full font-semibold text-xs text-white bg-orange hover:bg-orange-light"
            >
              Retry
            </button>
          )}
          <Link
            href={ROUTES.CASINO}
            className="btn-ghost px-6 py-2 rounded-full font-semibold text-xs text-text border border-border-subtle"
          >
            Back to Lobby
          </Link>
        </div>
      </div>
    );
  }
  // 3. Render Game Iframe Console view
  return (
    <>
      <TopBar />
      <div className="fixed top-14 bottom-0 left-0 right-0 z-40 bg-[#07070B] flex flex-col select-none overflow-hidden">
        {/* ── Topbar control console ── */}
        <div className="h-14 bg-[#0F111A] border-b border-white/5 flex items-center justify-between px-4">
          {/* Left: Back button & titles */}
          <div className="flex items-center gap-3.5">
            <button
              onClick={handleBack}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="flex flex-col">
              <span className="text-[13px] font-semibold text-slate-100 leading-tight">
                {game?.name || "Casino Game"}
              </span>
              <span className="text-[10px] text-slate-400 leading-tight font-medium">
                by {game?.providerName || "Premium Partner"}
              </span>
            </div>
          </div>
 
          {/* Center/Right: Balance and system actions */}
          <div className="flex items-center gap-3">
            {/* Real-time Wallet Indicator */}
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#181B2B] border border-white/5">
              <span className="w-1.5 h-1.5 rounded-full bg-green animate-pulse" />
              <span className="text-[11px] text-slate-400 font-medium">KES</span>
              <span className="text-[11px] font-mono font-semibold text-[#D4A843] tabular-nums">
                {balance ? Number(balance.availableAmount).toLocaleString("en-KE", { minimumFractionDigits: 2 }) : "0.00"}
              </span>
            </div>
 
            <div className="h-6 w-px bg-white/10 hidden sm:block" />
 
            {/* Quick controls */}
            <div className="flex items-center gap-1">
              <button
                onClick={handleReload}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                title="Refresh Game"
              >
                <RefreshCw size={14} />
              </button>
              <button
                onClick={() => setSoundEnabled(!soundEnabled)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                title={soundEnabled ? "Mute" : "Unmute"}
              >
                {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
              <button
                onClick={() => {
                  const element = document.documentElement;
                  if (document.fullscreenElement) {
                    document.exitFullscreen().catch(() => {});
                  } else {
                    element.requestFullscreen().catch(() => {});
                  }
                }}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors hidden sm:inline-flex"
                title="Fullscreen Mode"
              >
                <Maximize2 size={14} />
              </button>
            </div>
          </div>
        </div>
 
        {/* ── Main Provider Game Iframe Panel ── */}
        <div className="flex-1 w-full bg-[#030305] relative">
          {launchUrl && (
            <iframe
              id="game-iframe"
              src={launchUrl}
              className="w-full h-full border-none outline-none"
              allow="autoplay; fullscreen"
            />
          )}
        </div>
      </div>
    </>
  );
}
