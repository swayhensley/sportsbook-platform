import { Text, View } from "react-native";
import type { LedgerEntryItemParsed } from "@repo/shared";
import { Mono } from "../Mono";
import { formatKes, formatTxDate } from "../../lib/format";

// Ledger types that represent money LEAVING the wallet — shown with a − sign and
// muted colour. Everything else is a credit. Display-only classification; the
// server owns the actual signed ledger amounts.
const DEBIT_TYPES = new Set<string>([
  "WITHDRAWAL",
  "WITHDRAWAL_HOLD",
  "BET_DEBIT",
  "GAME_DEBIT",
  "BONUS_DEBIT",
  "ADJUSTMENT_DEBIT",
]);

// Human labels for the common types; unmapped types fall back to the raw code.
const TYPE_LABELS: Record<string, string> = {
  DEPOSIT: "Deposit",
  WITHDRAWAL: "Withdrawal",
  BET_DEBIT: "Bet placed",
  BET_WIN_CREDIT: "Bet won",
  BET_REFUND: "Bet refund",
  GAME_DEBIT: "Casino stake",
  GAME_WIN_CREDIT: "Casino win",
  BONUS_CREDIT: "Bonus",
};

export function TransactionRow({ entry }: { entry: LedgerEntryItemParsed }) {
  const isDebit = DEBIT_TYPES.has(entry.type);
  const label = TYPE_LABELS[entry.type] ?? entry.type;
  return (
    <View className="flex-row items-center justify-between py-3 border-t border-card-border" testID="transaction-row">
      <View className="gap-0.5">
        <Text className="font-body text-sm text-text">{label}</Text>
        <Mono className="text-text-muted text-[11px]">{formatTxDate(entry.createdAt)}</Mono>
      </View>
      <Mono className={`text-sm ${isDebit ? "text-text-secondary" : "text-state-green"}`}>
        {isDebit ? "−" : "+"}
        {formatKes(entry.amount)}
      </Mono>
    </View>
  );
}
