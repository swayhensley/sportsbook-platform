"use client";

import CanonicalOddsButton from "@/components/betting/OddsButton";

type OddsButtonProps = {
  odds: string | number;
  label?: string;
  isSelected?: boolean;
  isSuspended?: boolean;
  onClick?: () => void;
  className?: string;
};

export default function OddsButton({
  odds,
  label = "",
  isSelected = false,
  isSuspended = false,
  onClick,
  className,
}: OddsButtonProps) {
  return (
    <CanonicalOddsButton
      odds={odds}
      label={label}
      suspended={isSuspended}
      onClick={onClick}
      className={className}
      variant="standard"
    />
  );
}
