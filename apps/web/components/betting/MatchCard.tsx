"use client";

import React from "react";
import MatchRow, { MatchRowProps } from "./MatchRow";

export type MatchCardProps = Omit<MatchRowProps, "variant">;

export default function MatchCard(props: MatchCardProps) {
  return <MatchRow {...props} variant="card" />;
}
