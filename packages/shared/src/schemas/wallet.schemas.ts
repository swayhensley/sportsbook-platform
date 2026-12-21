/* ─────────────────────────────────────────────
   Sportsbook Platform — Wallet & Bonus boundary schemas

   Zod validation for the wallet/bonus read models
   at the FE→API boundary (CLAUDE.md §4: all Zod
   schemas live in @repo/shared). The api-client
   Zod-parses every response here before it reaches
   web/mobile UI, so a shape drift fails loudly at
   the edge instead of rendering NaN downstream.
   Decimal fields are strings on the wire.
   ───────────────────────────────────────────── */

import { z } from "zod";

// GET /wallets/balance — the segregated buckets (mirrors WalletBalance type).
export const walletBalanceSchema = z.object({
  availableAmount: z.string(),
  reservedAmount: z.string(),
  bonusAmount: z.string(),
  currency: z.string(),
});
export type WalletBalanceParsed = z.infer<typeof walletBalanceSchema>;

// BonusGrant lifecycle (mirrors BonusGrantStatus type / the DB enum).
export const bonusGrantStatusSchema = z.enum([
  "PENDING",
  "ACTIVE",
  "WAGERING",
  "CLEARED",
  "EXPIRED",
  "FORFEITED",
]);

// GET /wallets/bonus — the live funding grant, or null (no live grant).
export const bonusGrantSummarySchema = z.object({
  status: bonusGrantStatusSchema,
  amount: z.string(),
  wageringProgress: z.string(),
  wageringRequired: z.string(),
  minOdds: z.string(),
  expiresAt: z.string().nullable(),
});
export type BonusGrantSummaryParsed = z.infer<typeof bonusGrantSummarySchema>;

// ── M-Pesa STK deposit (POST /payments/mpesa/initiate → GET /payments/mpesa/:id) ──

// Initiate response — the checkoutRequestId the client then polls (202 Accepted).
export const mpesaInitiateResponseSchema = z.object({
  checkoutRequestId: z.string().min(1),
  message: z.string(),
});
export type MpesaInitiateParsed = z.infer<typeof mpesaInitiateResponseSchema>;

// The three states the API models. Timeout/cancelled are NOT separate server
// states — the server maps a cancelled/failed STK to FAILED; the client applies
// its own timeout horizon on top (a distinct client-only state, never a server one).
export const depositStatusSchema = z.enum(["PENDING", "COMPLETED", "FAILED"]);
export type DepositStatus = z.infer<typeof depositStatusSchema>;

// Status poll response — read from the server's Redis cache (never Daraja).
export const mpesaDepositStatusSchema = z.object({
  status: depositStatusSchema,
  amount: z.number(),
});
export type MpesaDepositStatusParsed = z.infer<typeof mpesaDepositStatusSchema>;

// GET /wallets/transactions — read-only ledger history row (display only; `type`
// stays a plain string so a new server ledger type never breaks the mobile list).
export const ledgerEntryItemSchema = z.object({
  id: z.string(),
  type: z.string(),
  status: z.string(),
  amount: z.string(),
  currency: z.string(),
  balanceBefore: z.string(),
  balanceAfter: z.string(),
  reference: z.string().nullable(),
  createdAt: z.string(),
});
export type LedgerEntryItemParsed = z.infer<typeof ledgerEntryItemSchema>;

// details of a 426 APP_UPGRADE_REQUIRED rejection (ADR-0008 M2) — drives the
// forced-upgrade screen. Both fields are server-authoritative.
export const appUpgradeRequiredDetailsSchema = z.object({
  minVersion: z.string(),
  downloadUrl: z.string(),
});
export type AppUpgradeRequiredDetailsParsed = z.infer<typeof appUpgradeRequiredDetailsSchema>;

// Placement rejection details — authoritative at-rejection values (POST /bets/place).
export const bonusStakeExceedsDetailsSchema = z.object({
  stake: z.string(),
  bonusBalance: z.string(),
});
export const bonusMinOddsDetailsSchema = z.object({
  totalOdds: z.string(),
  minOdds: z.string(),
});
export const insufficientFundsDetailsSchema = z.object({
  required: z.string().optional(),
  available: z.string().optional(),
});
