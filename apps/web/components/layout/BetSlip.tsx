"use client";

import { useBetSlipStore } from "@/store/betSlip.store";
import { cn } from "@/lib/utils";
import { X, Receipt, Trash2, CheckCircle, ArrowRight } from "lucide-react";
import { useState, useEffect } from "react";
import { usePlaceBet } from "@/hooks/usePlaceBet";
import { useBonusGrant } from "@/hooks/useBonusGrant";
import { useAuthStore } from "@/store/auth.store";
import BonusFundingIndicator from "@/components/betting/BonusFundingIndicator";
import { SoccerBallIcon } from "@/components/shared/SportIcons";

type BetSlipProps = {
  isMobileDrawer?: boolean;
  onCloseMobile?: () => void;
};

function calculateKenyaTax(stake: number, totalOdds: number) {
  if (stake <= 0) {
    return { exciseTax: 0, effectiveStake: 0, grossPayout: 0, netWinnings: 0, wht: 0, netPayout: 0 };
  }
  const exciseTax = stake * 0.125;
  const effectiveStake = stake - exciseTax;
  const grossPayout = effectiveStake * totalOdds;
  const netWinnings = grossPayout - effectiveStake;
  const wht = netWinnings > 0 ? netWinnings * 0.20 : 0;
  const netPayout = grossPayout - wht;
  return { exciseTax, effectiveStake, grossPayout, netWinnings, wht, netPayout };
}

export default function BetSlip({ isMobileDrawer = false, onCloseMobile }: BetSlipProps) {
  const store = useBetSlipStore();
  const selections = store.selections;
  const stakeInput = store.stakeInput;
  const betType = store.betType;
  const removeSelection = store.removeSelection;
  const updateStake = store.updateStake;
  const setBetType = store.setBetType;
  const clearSlip = store.reset;

  // Local state for presentation-only receipt after place bet
  const [placedReceipt, setPlacedReceipt] = useState<{
    id: string;
    selections: typeof selections;
    stake: number;
    potentialReturn: number;
  } | null>(null);

  // Calculations
  const hasSelections = selections.length > 0;
  const numericStake = parseFloat(stakeInput) || 0;

  // Bonus funding context: the live grant + segregated bonus balance drive the
  // "Paying with bonus" indicator (funds are bonus-first, D2 no-mix). Refetched
  // on slip open so the indicator reflects the latest bucket before placement.
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const bonusAmount = useAuthStore((s) => s.balance?.bonusAmount ?? "0");
  const { data: bonusGrant, refetch: refetchBonusGrant } = useBonusGrant({
    enabled: isAuthenticated,
  });
  const hasLiveGrant = !!bonusGrant;
  const isOpen = store.isOpen;
  useEffect(() => {
    if (isOpen && isAuthenticated) refetchBonusGrant();
  }, [isOpen, isAuthenticated, refetchBonusGrant]);

  // Centralized bet placement hook
  const placeBetMutation = usePlaceBet({
    onSuccess: (data) => {
      setPlacedReceipt({
        id: data.betSlipId,
        selections: [...selections],
        stake: numericStake,
        potentialReturn: parseFloat(data.potentialPayout),
      });
    },
  });

  const handleStakeChange = (val: string) => {
    // Only allow numbers and decimal point
    if (val === "" || /^\d*\.?\d*$/.test(val)) {
      updateStake(val);
    }
  };

  const handlePlaceBet = (e: React.FormEvent) => {
    e.preventDefault();
    placeBetMutation.mutate();
  };

  const resetPlaced = () => {
    setPlacedReceipt(null);
  };

  let totalOdds = 1;
  let potentialReturn = 0;
  let totalStake = 0;
  let exciseTax = 0;
  let wht = 0;
  let netPayout = 0;

  if (hasSelections) {
    if (betType === "acca" || betType === "multiples") {
      totalOdds = selections.reduce((acc, sel) => acc * (sel.odds || 1.0), 1);
      potentialReturn = numericStake * totalOdds;
      totalStake = numericStake;

      const tax = calculateKenyaTax(totalStake, totalOdds);
      exciseTax = tax.exciseTax;
      wht = tax.wht;
      netPayout = tax.netPayout;
    } else {
      // Singles: stake is per selection
      totalOdds = selections.reduce((acc, sel) => acc + (sel.odds || 1.0), 0) / selections.length;
      potentialReturn = selections.reduce((acc, sel) => acc + numericStake * (sel.odds || 1.0), 0);
      totalStake = numericStake * selections.length;

      const taxList = selections.map((sel) => calculateKenyaTax(numericStake, sel.odds || 1.0));
      exciseTax = taxList.reduce((sum, t) => sum + t.exciseTax, 0);
      wht = taxList.reduce((sum, t) => sum + t.wht, 0);
      netPayout = taxList.reduce((sum, t) => sum + t.netPayout, 0);
    }
  }

  // Predefined quick stakes
  const QUICK_STAKES = [50, 100, 200, 500, 1000];

  return (
    <div
      className={cn(
        "bg-card flex flex-col h-full select-none",
        isMobileDrawer ? "w-full" : "fixed right-0 top-[56px] z-40 border-l border-border-subtle"
      )}
      style={isMobileDrawer ? {} : { width: "var(--betslip-width)", height: "calc(100vh - 56px)" }}
      data-testid="betslip-panel"
    >
      {/* ── Header ── */}
      {isMobileDrawer ? (
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-border-subtle bg-card">
          <div className="flex items-center gap-2">
            <span className="w-5.5 h-5.5 rounded-full bg-state-green text-white flex items-center justify-center text-[11px] font-black font-mono px-1.5">
              {selections.length}
            </span>
            <span className="font-heading font-bold text-sm text-text">
              Bet Slip
            </span>
          </div>
          <div className="flex items-center gap-3">
            {hasSelections && (
              <button
                onClick={clearSlip}
                type="button"
                className="text-xs text-text-muted hover:text-state-red transition-colors p-1 border-0 bg-transparent"
                title="Clear All"
              >
                <Trash2 size={16} />
              </button>
            )}
            <button
              onClick={onCloseMobile}
              type="button"
              className="p-1 rounded-md text-text-muted hover:text-text transition-colors border-0 bg-transparent"
            >
              <X size={20} />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-border-subtle bg-card-hover">
          <div className="flex items-center gap-2">
            <Receipt size={16} className={cn("text-text-secondary", hasSelections && "text-primary")} />
            <span className="font-heading font-semibold text-sm text-text">
              {hasSelections ? `Bet Slip (${selections.length})` : "Bet Slip"}
            </span>
          </div>
          {hasSelections && (
            <button
              onClick={clearSlip}
              type="button"
              className="text-[11px] text-text-muted hover:text-state-red transition-colors flex items-center gap-1 border-0 bg-transparent"
            >
              <Trash2 size={12} />
              <span>Clear All</span>
            </button>
          )}
        </div>
      )}

      {/* ── Placed Success View ── */}
      {placedReceipt ? (
        <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-center text-center gap-4 animate-in bg-card">
          <div className="w-12 h-12 rounded-full bg-state-green/10 border border-state-green/30 flex items-center justify-center text-state-green mb-2">
            <CheckCircle size={28} />
          </div>
          <div>
            <h3 className="font-heading font-bold text-sm text-text">Bet Placed Successfully!</h3>
            <p className="text-[11px] text-text-muted font-mono mt-1">Receipt ID: {placedReceipt.id}</p>
          </div>

          <div className="w-full bg-card-hover border border-border-subtle rounded-xl p-4 flex flex-col gap-2.5 text-xs text-left">
            <div className="flex justify-between border-b border-border-subtle pb-2">
              <span className="text-text-secondary">Type</span>
              <span className="font-semibold text-text uppercase font-heading text-[10px] tracking-wider">
                {placedReceipt.selections.length > 1 ? "Multiples" : "Single"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">Selections</span>
              <span className="font-mono text-text font-medium">{placedReceipt.selections.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">Total Stake</span>
              <span className="font-mono text-text font-medium">KES {placedReceipt.stake.toFixed(2)}</span>
            </div>
            <div className="flex justify-between items-center mt-1 pt-2 border-t border-border-subtle">
              <span className="text-text-secondary font-semibold">To Return</span>
              <span className="font-mono text-gold font-bold text-sm">KES {placedReceipt.potentialReturn.toFixed(2)}</span>
            </div>
          </div>

          <button
            onClick={resetPlaced}
            type="button"
            className="w-full h-11 bg-primary hover:bg-primary-dark text-white font-semibold text-xs rounded-lg uppercase tracking-wider transition-all mt-2 border-0"
          >
            Done
          </button>
        </div>
      ) : hasSelections ? (
        /* ── Active Selections View ── */
        <>
          {/* Tabs: Single | Multiple */}
          {isMobileDrawer ? (
            <div className="flex p-1 bg-card-hover border border-border-subtle rounded-xl gap-1.5 mx-4 my-2.5">
              <button
                onClick={() => setBetType("single")}
                type="button"
                className={cn(
                  "flex-1 py-1.5 text-center rounded-lg text-xs font-bold transition-all border-0 bg-transparent",
                  betType === "single"
                    ? "bg-card text-primary shadow-sm border border-border-subtle"
                    : "text-text-secondary hover:text-text"
                )}
              >
                Single
              </button>
              <button
                onClick={() => setBetType("acca")}
                type="button"
                className={cn(
                  "flex-1 py-1.5 text-center rounded-lg text-xs font-bold transition-all border-0 bg-transparent",
                  (betType === "acca" || betType === "multiples")
                    ? "bg-card text-primary shadow-sm border border-border-subtle"
                    : "text-text-secondary hover:text-text"
                )}
              >
                Multiple
              </button>
            </div>
          ) : (
            <div className="flex border-b border-border-subtle bg-card-hover text-xs font-body">
              <button
                onClick={() => setBetType("single")}
                type="button"
                className={cn(
                  "flex-1 text-center py-2.5 font-medium transition-all border-b-2 text-text-secondary border-transparent bg-transparent",
                  betType === "single"
                    ? "border-primary text-primary font-semibold"
                    : "hover:text-text"
                )}
                data-testid="betslip-tab-single"
              >
                Single
              </button>
              <button
                onClick={() => setBetType("acca")}
                type="button"
                className={cn(
                  "flex-1 text-center py-2.5 font-medium transition-all border-b-2 text-text-secondary border-transparent bg-transparent",
                  (betType === "acca" || betType === "multiples")
                    ? "border-primary text-primary font-semibold"
                    : "hover:text-text"
                )}
                data-testid="betslip-tab-acca"
              >
                Multiples
              </button>
            </div>
          )}

          {/* List of Selections */}
          {isMobileDrawer ? (
            <div className="flex-1 overflow-y-auto flex flex-col bg-card" data-testid="betslip-selection-list">
              {selections.map((sel) => {
                const warning = store.oddsWarnings[sel.selectionId];
                const hasOddsWarning = warning && !warning.accepted;
                const isSuspended = !!store.suspendedSelections[sel.selectionId];

                return (
                  <div
                    key={sel.selectionId}
                    className={cn(
                      "flex py-3.5 border-b border-border-subtle last:border-0 text-left bg-card px-4 relative transition-all",
                      isSuspended && "bg-state-red/5"
                    )}
                  >
                    {/* Remove button on the left */}
                    <button
                      onClick={() => removeSelection(sel.selectionId)}
                      type="button"
                      className="text-text-muted hover:text-state-red transition-colors p-1 mr-2.5 self-start mt-0.5 border-0 bg-transparent"
                    >
                      <X size={16} />
                    </button>

                    {/* Selection details container */}
                    <div className="flex-1 flex flex-col gap-1 pr-1">
                      {/* First row: Icon + Selection Name (Bold) + Odds (Far Right) */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <SoccerBallIcon size={14} className="text-text-secondary" />
                          <span className="text-sm font-bold text-text leading-none capitalize">
                            {sel.market}
                          </span>
                        </div>
                        <span
                          className={cn(
                            "font-mono text-sm font-black tabular-nums",
                            isSuspended ? "text-text-muted line-through" : "text-text"
                          )}
                        >
                          {sel.odds.toFixed(2)}
                        </span>
                      </div>

                      {/* Second row: Teams */}
                      <div className="text-[11px] font-semibold text-text-secondary mt-0.5">
                        {sel.homeTeam} vs {sel.awayTeam}
                      </div>

                      {/* Third row: Market */}
                      <div className="text-[10px] text-text-muted font-bold uppercase tracking-wide">
                        {sel.marketName}
                      </div>

                      {/* Inline Warning for Odds Drift / Changed */}
                      {hasOddsWarning && (
                        <div
                          data-testid={`odds-warning-${sel.selectionId}`}
                          className="mt-2 flex items-center justify-between bg-yellow-500/10 border border-yellow-500/20 rounded px-2 py-1"
                        >
                          <span className="text-[9px] text-yellow-600 font-bold leading-normal">
                            ⚠️ Odds changed: {sel.odds.toFixed(2)} → {warning.currentOdds.toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={() => store.acceptOddsWarning(sel.selectionId)}
                            data-testid={`accept-odds-${sel.selectionId}`}
                            className="text-[9px] font-bold text-primary hover:underline focus:outline-none bg-primary/10 px-1.5 py-0.5 rounded shrink-0 border-0"
                          >
                            Accept
                          </button>
                        </div>
                      )}

                      {/* Inline Warning for Suspended market */}
                      {isSuspended && (
                        <div
                          data-testid={`suspended-warning-${sel.selectionId}`}
                          className="mt-2 bg-state-red/10 border border-state-red/20 text-state-red rounded px-2 py-1 text-[9px] font-bold"
                        >
                          🚫 Market suspended — removed
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2 bg-card" data-testid="betslip-selection-list">
              {selections.map((sel) => {
                const warning = store.oddsWarnings[sel.selectionId];
                const hasOddsWarning = warning && !warning.accepted;
                const isSuspended = !!store.suspendedSelections[sel.selectionId];

                return (
                  <div
                    key={sel.selectionId}
                    className={cn(
                      "bg-card border border-border-subtle rounded-xl p-3 flex flex-col gap-1.5 relative hover:border-border transition-all",
                      isSuspended && "bg-state-red/5 border-state-red/20"
                    )}
                  >
                    {/* Remove button */}
                    <button
                      onClick={() => removeSelection(sel.selectionId)}
                      type="button"
                      className="absolute top-2 right-2 text-text-muted hover:text-text transition-colors p-1 border-0 bg-transparent"
                    >
                      <X size={13} />
                    </button>

                    {/* Event info */}
                    <div className="pr-5 text-left">
                      {/* League */}
                      <span className="text-[9px] uppercase tracking-wider text-text-muted font-semibold">
                        {sel.league}
                      </span>
                      {/* Teams */}
                      <h4 className="text-xs font-semibold text-text mt-0.5 leading-snug">
                        {sel.homeTeam} vs {sel.awayTeam}
                      </h4>
                    </div>

                    {/* Selection Details */}
                    <div className="flex items-center justify-between mt-1 bg-card-hover px-2.5 py-1.5 rounded-lg border border-border-subtle">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">
                          {sel.market.toUpperCase()}
                        </span>
                        <span className="text-xs font-medium text-text-secondary">
                          {sel.marketName}
                        </span>
                      </div>
                      <span
                        className={cn(
                          "font-mono text-xs font-bold tabular-nums",
                          isSuspended ? "text-text-muted line-through" : "text-odds-text"
                        )}
                      >
                        {sel.odds.toFixed(2)}
                      </span>
                    </div>

                    {/* Inline Warning for Odds Drift / Changed */}
                    {hasOddsWarning && (
                      <div
                        data-testid={`odds-warning-${sel.selectionId}`}
                        className="mt-2 flex items-center justify-between bg-yellow-500/10 border border-yellow-500/20 rounded px-2 py-1"
                      >
                        <span className="text-[9px] text-yellow-600 font-bold leading-normal">
                          ⚠️ Odds changed: {sel.odds.toFixed(2)} → {warning.currentOdds.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => store.acceptOddsWarning(sel.selectionId)}
                          data-testid={`accept-odds-${sel.selectionId}`}
                          className="text-[9px] font-bold text-primary hover:underline focus:outline-none bg-primary/10 px-1.5 py-0.5 rounded shrink-0 border-0"
                        >
                          Accept
                        </button>
                      </div>
                    )}

                    {/* Inline Warning for Suspended market */}
                    {isSuspended && (
                      <div
                        data-testid={`suspended-warning-${sel.selectionId}`}
                        className="mt-2 bg-state-red/10 border border-state-red/20 text-state-red rounded px-2 py-1 text-[9px] font-bold"
                      >
                        🚫 Market suspended — removed
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom stake and place bet panel */}
          {isMobileDrawer ? (
            <form
              onSubmit={handlePlaceBet}
              className="border-t border-border-subtle bg-card-hover px-4 py-3.5 flex flex-col gap-3"
            >
              {/* Stake Input Box */}
              <div className="flex items-center justify-between py-1 border-b border-border-subtle/80">
                <span className="text-xs font-bold text-text-secondary">
                  {betType === "single" ? "Stake per selection" : "Total Stake"}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-text-muted">KES</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    pattern="[0-9]*"
                    placeholder="0"
                    value={stakeInput}
                    onChange={(e) => handleStakeChange(e.target.value)}
                    data-testid="stake-amount-input"
                    className="w-24 h-8 bg-card border border-border-subtle rounded-md px-2 text-right text-xs font-mono tabular-nums font-bold text-text focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                  />
                </div>
              </div>

              {/* Quick Stakes Buttons */}
              <div className="flex gap-1.5 overflow-x-auto scrollbar-hidden py-0.5">
                {QUICK_STAKES.map((amt) => (
                  <button
                    type="button"
                    key={amt}
                    onClick={() => handleStakeChange(amt.toString())}
                    className="px-3 py-1.5 bg-card hover:bg-card-hover border border-border-subtle rounded-lg text-[10px] font-mono font-bold text-text-secondary hover:text-text transition-all whitespace-nowrap"
                  >
                    {amt}
                  </button>
                ))}
              </div>

              {/* Paying-with-bonus indicator (before placement) */}
              <BonusFundingIndicator
                stake={numericStake}
                bonusAmount={bonusAmount}
                hasLiveGrant={hasLiveGrant}
              />

              {/* Insufficient Funds Warning */}
              {store.insufficientFundsError && (
                <div
                  data-testid="insufficient-funds-warning"
                  className="text-[10px] text-state-red font-semibold text-left leading-normal"
                >
                  {store.insufficientFundsError}
                </div>
              )}

              {/* Bonus placement rejection */}
              {store.bonusRejection && (
                <div
                  data-testid="bonus-rejection-warning"
                  className="text-[10px] text-state-red font-semibold text-left leading-normal"
                >
                  {store.bonusRejection}
                </div>
              )}

              {/* Odds / Returns Info */}
              <div className="flex flex-col gap-1.5 text-xs py-1.5 border-t border-border-subtle/40 mt-1">
                {(betType === "acca" || betType === "multiples") && (
                  <div className="flex justify-between items-center">
                    <span className="text-text-muted font-semibold">Total Odds</span>
                    <span className="font-mono text-text font-bold tabular-nums">
                      {totalOdds.toFixed(2)}
                    </span>
                  </div>
                )}
                {numericStake > 0 && (
                  <>
                    <div className="flex justify-between items-center text-[10px] text-text-muted">
                      <span>Excise Tax (12.5%)</span>
                      <span className="font-mono font-medium">-KES {exciseTax.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-[10px] text-text-muted border-b border-border-subtle/30 pb-1.5 mb-1">
                      <span>Withholding Tax (20% on winnings)</span>
                      <span className="font-mono font-medium">-KES {wht.toFixed(2)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-text-secondary font-bold">To Return (Net)</span>
                  <span className="font-mono text-gold text-sm font-black tabular-nums">
                    KES {netPayout.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Place Bet Button */}
              <button
                type="submit"
                data-testid="place-bet-button"
                disabled={numericStake <= 0 || store.isSubmitting}
                className={cn(
                  "w-full h-11 rounded-xl font-bold text-xs text-white uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-md border-0",
                  numericStake > 0 && !store.isSubmitting
                    ? "bg-primary hover:bg-primary-dark active:scale-[0.98] shadow-primary/10"
                    : "bg-text-disabled/20 text-text-disabled cursor-not-allowed opacity-40 shadow-none"
                )}
              >
                {store.isSubmitting ? "Placing bet..." : "Place Bet"}
              </button>
            </form>
          ) : (
            <form
              onSubmit={handlePlaceBet}
              className="border-t border-border-subtle bg-card-hover p-3 flex flex-col gap-3"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs text-text-secondary font-medium">
                  <span>{(betType === "acca" || betType === "multiples") ? "Stake" : "Stake per selection"}</span>
                  {betType === "single" && selections.length > 1 && (
                    <span className="font-mono text-text font-semibold">Total: KES {totalStake.toFixed(2)}</span>
                  )}
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-text-muted">
                    KES
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    pattern="[0-9]*"
                    placeholder="0.00"
                    value={stakeInput}
                    onChange={(e) => handleStakeChange(e.target.value)}
                    data-testid="stake-amount-input"
                    className="w-full h-11 bg-card border border-border-subtle rounded-lg pl-12 pr-4 py-3 text-sm font-mono text-text placeholder-text-muted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
                  />
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto scrollbar-hidden">
                {QUICK_STAKES.map((amt) => (
                  <button
                    type="button"
                    key={amt}
                    onClick={() => handleStakeChange(amt.toString())}
                    className="px-3 py-1.5 bg-card hover:bg-card-hover border border-border-subtle rounded-lg text-[11px] font-mono text-text-secondary hover:text-text transition-all whitespace-nowrap"
                  >
                    +{amt}
                  </button>
                ))}
              </div>

              {/* Paying-with-bonus indicator (before placement) */}
              <BonusFundingIndicator
                stake={numericStake}
                bonusAmount={bonusAmount}
                hasLiveGrant={hasLiveGrant}
              />

              {store.insufficientFundsError && (
                <div
                  data-testid="insufficient-funds-warning"
                  className="flex flex-col bg-state-red/10 border border-state-red/20 rounded p-2.5 text-center"
                >
                  <span className="text-[10px] text-state-red font-bold leading-tight">
                    {store.insufficientFundsError}
                  </span>
                </div>
              )}

              {store.bonusRejection && (
                <div
                  data-testid="bonus-rejection-warning"
                  className="flex flex-col bg-state-red/10 border border-state-red/20 rounded p-2.5 text-center"
                >
                  <span className="text-[10px] text-state-red font-bold leading-tight">
                    {store.bonusRejection}
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-2 bg-card border border-border-subtle rounded-xl p-3 text-xs">
                {(betType === "acca" || betType === "multiples") && (
                  <div className="flex justify-between border-b border-border-subtle pb-2">
                    <span className="text-text-secondary">Total Odds</span>
                    <span className="font-mono text-text font-bold tabular-nums">
                      {totalOdds.toFixed(2)}
                    </span>
                  </div>
                )}
                {numericStake > 0 && (
                  <>
                    <div className="flex justify-between text-[10px] text-text-muted">
                      <span>Excise Tax (12.5%)</span>
                      <span className="font-mono font-medium">-KES {exciseTax.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-[10px] text-text-muted border-b border-border-subtle/30 pb-2">
                      <span>Withholding Tax (20% on winnings)</span>
                      <span className="font-mono font-medium">-KES {wht.toFixed(2)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between items-center pt-1">
                  <span className="text-text-secondary font-bold">To Return (Net)</span>
                  <span className="font-mono text-gold text-base font-bold tabular-nums">
                    KES {netPayout.toFixed(2)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                data-testid="place-bet-button"
                disabled={numericStake <= 0 || store.isSubmitting}
                className={cn(
                  "w-full h-11 rounded-lg font-semibold text-xs text-white uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-md border-0",
                  numericStake > 0 && !store.isSubmitting
                    ? "bg-primary hover:bg-primary-dark active:scale-[0.98] shadow-primary/10"
                    : "bg-text-disabled/20 text-text-disabled cursor-not-allowed opacity-40 shadow-none"
                )}
              >
                {store.isSubmitting ? (
                  <span>Placing bet...</span>
                ) : (
                  <>
                    <span>Place Bet</span>
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </form>
          )}
        </>
      ) : (
        /* ── Empty State View ── */
        <div className="flex-1 p-6 flex flex-col items-center justify-center text-center gap-3 bg-card" data-testid="betslip-empty-state">
          <Receipt size={32} className="text-text-muted opacity-60" />
          <div>
            <h3 className="font-heading font-semibold text-xs text-text-muted">Your bet slip is empty</h3>
            <p className="text-[11px] text-text-muted mt-1 max-w-[180px] mx-auto leading-relaxed">
              Click on the odds buttons of any match to add selection.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
