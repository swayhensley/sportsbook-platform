-- AlterEnum: add WITHDRAWAL_HOLD and WITHDRAWAL_REVERSAL to LedgerEntryType
-- These are used to track the two-phase withdrawal flow:
--   WITHDRAWAL_HOLD    — immediate debit when withdrawal is requested
--   WITHDRAWAL_REVERSAL — credit-back when B2C payment fails

ALTER TYPE "LedgerEntryType" ADD VALUE 'WITHDRAWAL_HOLD';
ALTER TYPE "LedgerEntryType" ADD VALUE 'WITHDRAWAL_REVERSAL';
