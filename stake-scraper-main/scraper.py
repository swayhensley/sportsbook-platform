"""
Stake.com Scraper — odds, bets, markets, highrollers
No browser. No Selenium. Direct GraphQL API.

Usage:
  python scraper.py --mode highrollers
  python scraper.py --mode trending
  python scraper.py --mode monitor --threshold 500
  python scraper.py --mode odds --fixture-id FIXTURE_ID

Telegram bot: https://t.me/stakecontrolbot
"""

import argparse
import csv
import requests
import time
from datetime import datetime

ENDPOINT = "https://stake.com/_api/graphql"
SESSION  = requests.Session()
SESSION.headers.update({
    "content-type": "application/json",
    "x-language": "en",
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
})

STABLE = {"USDT", "USDC", "BUSD", "DAI", "USD"}


def get_prices() -> dict:
    try:
        r = SESSION.get("https://api.binance.com/api/v3/ticker/price", timeout=8)
        prices = {s: 1.0 for s in STABLE}
        for item in r.json():
            if item["symbol"].endswith("USDT"):
                prices[item["symbol"][:-4]] = float(item["price"])
        return prices
    except Exception:
        return {s: 1.0 for s in STABLE}


def gql(query: str, variables: dict | None = None) -> dict:
    r = SESSION.post(ENDPOINT, json={"query": query, "variables": variables or {}}, timeout=15)
    return r.json()


def scrape_highrollers(limit: int = 25, threshold: float = 0) -> list:
    prices = get_prices()
    data = gql("""
        query($limit: Int) {
          highrollerSportBets(limit: $limit) {
            id bet { ... on SportBet {
              id amount currency potentialMultiplier active createdAt
              user { name preferenceHideBets }
              outcomes { odds fixtureName outcome { name }
                fixture { name status tournament { category { sport { name slug } } } }
              }
            }}
          }
        }
    """, {"limit": limit})

    rows = []
    for item in (data.get("data") or {}).get("highrollerSportBets") or []:
        bet = item.get("bet") or {}
        amount   = float(bet.get("amount") or 0)
        currency = (bet.get("currency") or "?").upper()
        usd      = amount * prices.get(currency, 0)
        if usd < threshold:
            continue
        user = bet.get("user") or {}
        oc   = (bet.get("outcomes") or [{}])[0]
        rows.append({
            "id":       (bet.get("id") or ""),
            "player":   "***" if user.get("preferenceHideBets") else (user.get("name") or "hidden"),
            "amount":   amount,
            "currency": currency,
            "usd":      round(usd, 2),
            "odds":     float(oc.get("odds") or 0),
            "mult":     float(bet.get("potentialMultiplier") or 0),
            "fixture":  oc.get("fixtureName") or "",
            "outcome":  (oc.get("outcome") or {}).get("name") or "",
            "sport":    (((oc.get("fixture") or {}).get("tournament") or {})
                         .get("category", {}).get("sport", {}).get("name") or ""),
            "active":   bet.get("active", False),
            "ts":       datetime.now().isoformat(),
        })
    return rows


def scrape_trending() -> list:
    data = gql("""
        query {
          sportHomepageTrendingMatches(sortBy: totalBetValue) {
            fixtureStatistics { totalUserCount totalBetCount totalBetValue }
            fixture {
              id name status
              data { ... on SportFixtureDataMatch { startTime competitors { name } } }
              tournament { category { sport { name slug } } }
              groups(groups: ["winner"]) {
                templates(limit: 1) {
                  markets(limit: 1) {
                    outcomes { id name odds active }
                  }
                }
              }
            }
          }
        }
    """)
    return (data.get("data") or {}).get("sportHomepageTrendingMatches") or []


def mode_highrollers(args):
    print(f"Stake.com Highroller Scraper | threshold=${args.threshold:,.0f}")
    print(f"Telegram: https://t.me/stakecontrolbot\n")
    rows = scrape_highrollers(limit=25, threshold=args.threshold)
    for r in rows:
        status = "LIVE" if r["active"] else "    "
        print(f"[{status}] {r['player']:<20} ${r['usd']:>8,.0f}  x{r['mult']:.2f}  {r['fixture'][:35]}  →  {r['outcome']}")
    if args.output:
        with open(args.output, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=rows[0].keys())
            w.writeheader(); w.writerows(rows)
        print(f"\nSaved {len(rows)} rows → {args.output}")


def mode_trending(args):
    print("Stake.com Trending Matches\n")
    matches = scrape_trending()
    print(f"{'Match':<40} {'Sport':<15} {'Users':>7} {'Bets':>7} {'Volume':>12}")
    print("─" * 85)
    for m in matches:
        stats   = m.get("fixtureStatistics") or {}
        fixture = m.get("fixture") or {}
        sport   = (fixture.get("tournament") or {}).get("category", {}).get("sport", {}).get("name", "?")
        print(
            f"{fixture.get('name','?')[:40]:<40} {sport:<15} "
            f"{stats.get('totalUserCount',0):>7} {stats.get('totalBetCount',0):>7} "
            f"${stats.get('totalBetValue',0):>11,.0f}"
        )


def mode_monitor(args):
    seen: set = set()
    print(f"Monitoring bets | threshold=${args.threshold:,.0f} | Ctrl+C to stop")
    print(f"Telegram alerts: https://t.me/stakecontrolbot\n")
    while True:
        rows = scrape_highrollers(limit=25, threshold=args.threshold)
        for r in rows:
            if r["id"] not in seen:
                seen.add(r["id"])
                ts = datetime.now().strftime("%H:%M:%S")
                print(f"[{ts}] {r['player']:<20} ${r['usd']:>8,.0f}  x{r['mult']:.2f}  {r['fixture']}")
        time.sleep(15)


def main():
    parser = argparse.ArgumentParser(description="Stake.com Scraper")
    parser.add_argument("--mode", choices=["highrollers", "trending", "monitor"], default="highrollers")
    parser.add_argument("--threshold", type=float, default=0)
    parser.add_argument("--output", type=str, default="")
    args = parser.parse_args()

    if args.mode == "highrollers":
        mode_highrollers(args)
    elif args.mode == "trending":
        mode_trending(args)
    elif args.mode == "monitor":
        mode_monitor(args)


if __name__ == "__main__":
    main()
