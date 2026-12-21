/* ─────────────────────────────────────────────
   Sportsbook Platform — Odds Feed Hooks
   
   Client-side hooks for fetching live odds data
   from our API proxy routes. These never touch
   The Odds API directly — all requests go through
   /api/sports, /api/odds/[sport], /api/scores/[sport].
   ───────────────────────────────────────────── */

"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { OddsSport, OddsMatch } from "@repo/shared";
import { ODDS_API_SPORTS } from "@repo/shared";

// ── useSports ──

type UseSportsResult = {
  sports: OddsSport[];
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
};

export function useSports(): UseSportsResult {
  // The /sports tabs are Odds-API-driven: each tab's `key` feeds useOdds(key) →
  // /api/odds/[sport], and the page filters/groups by ODDS_API_SPORTS. The
  // backend /api/sports returns DB sports ({ id, name, slug }) with no Odds-API
  // key/group/title, which emptied the nav. Source the catalog directly so the
  // shape (key/group/title) matches OddsSport and the tabs populate.
  const sports = useMemo<OddsSport[]>(
    () =>
      ODDS_API_SPORTS.map((s) => ({
        key: s.apiKey,
        group: s.group,
        title: s.title,
        description: "",
        active: true,
      })),
    []
  );

  return { sports, isLoading: false, error: null, refetch: () => {} };
}

// ── useOdds ──

type UseOddsResult = {
  matches: OddsMatch[];
  isLoading: boolean;
  error: string | null;
  requestsRemaining: number;
  refetch: () => void;
};

/**
 * Fetch odds for a specific sport.
 * Does NOT auto-refresh to conserve API quota.
 * Call `refetch()` manually or via a refresh button.
 */
export function useOdds(sportKey: string | null): UseOddsResult {
  const [matches, setMatches] = useState<OddsMatch[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestsRemaining, setRequestsRemaining] = useState(0);

  const fetchOdds = useCallback(async () => {
    if (!sportKey) return;

    try {
      setIsLoading(true);
      setError(null);
      const res = await fetch(`/api/v1/odds/${sportKey}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setMatches(data.matches ?? []);
      setRequestsRemaining(data.requestsRemaining ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch odds");
    } finally {
      setIsLoading(false);
    }
  }, [sportKey]);

  useEffect(() => {
    fetchOdds();
  }, [fetchOdds]);

  return { matches, isLoading, error, requestsRemaining, refetch: fetchOdds };
}

// ── useMultiSportOdds ──

/**
 * Fetch odds for multiple sports and merge them.
 * Used for the homepage "Top Matches" section.
 */
export function useMultiSportOdds(sportKeys: string[]): UseOddsResult {
  const [matches, setMatches] = useState<OddsMatch[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestsRemaining, setRequestsRemaining] = useState(0);
  const keysRef = useRef(sportKeys);

  // Stabilize the keys reference
  const keysStr = sportKeys.join(",");

  const fetchAll = useCallback(async () => {
    const keys = keysRef.current;
    if (keys.length === 0) return;

    try {
      setIsLoading(true);
      setError(null);

      const results = await Promise.allSettled(
        keys.map((key) =>
          fetch(`/api/v1/odds/${key}`).then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status} for ${key}`);
            return r.json();
          })
        )
      );

      const allMatches: OddsMatch[] = [];
      let lastRemaining = 0;

      for (const result of results) {
        if (result.status === "fulfilled") {
          allMatches.push(...(result.value.matches ?? []));
          lastRemaining = result.value.requestsRemaining ?? lastRemaining;
        }
      }

      // Sort: live first, then by commence time
      allMatches.sort((a, b) => {
        if (a.isLive && !b.isLive) return -1;
        if (!a.isLive && b.isLive) return 1;
        return (
          new Date(a.commenceTime).getTime() -
          new Date(b.commenceTime).getTime()
        );
      });

      setMatches(allMatches);
      setRequestsRemaining(lastRemaining);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch odds");
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keysStr]);

  useEffect(() => {
    keysRef.current = sportKeys;
  }, [sportKeys]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  return { matches, isLoading, error, requestsRemaining, refetch: fetchAll };
}
