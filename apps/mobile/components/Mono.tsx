import { Text, type TextProps } from "react-native";

/**
 * Every numeric value in the app renders in JetBrains Mono — this is LAW,
 * exactly as on web (CLAUDE.md §7). Route all odds, stakes, balances, payouts,
 * and currency amounts through <Mono> so the rule is enforced in one place
 * rather than remembered per-call-site.
 */
export function Mono({ className, ...rest }: TextProps) {
  return <Text className={`font-mono ${className ?? ""}`} {...rest} />;
}
