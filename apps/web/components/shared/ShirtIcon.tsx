"use client";

import React from "react";

type ShirtIconProps = {
  className?: string;
  primaryColor?: string;
  secondaryColor?: string;
  size?: number;
};

export default function ShirtIcon({
  className,
  primaryColor = "#2B3990",
  secondaryColor = "#F26522",
  size = 20,
}: ShirtIconProps) {
  // Generate a unique mask id per instance to prevent clashes
  const maskId = React.useId().replace(/[^a-zA-Z0-9]/g, "");

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <mask id={maskId}>
          {/* Mask matching the shirt profile */}
          <path
            d="M6 3.5L2 6.5L3.5 10.5L6.5 9V20.5H17.5V9L20.5 10.5L22 6.5L18 3.5H15.5C15.5 5.2 14 6.5 12 6.5C10 6.5 8.5 5.2 8.5 3.5H6Z"
            fill="#FFFFFF"
          />
        </mask>
      </defs>

      {/* Main Base Kit Shape */}
      <path
        d="M6 3.5L2 6.5L3.5 10.5L6.5 9V20.5H17.5V9L20.5 10.5L22 6.5L18 3.5H15.5C15.5 5.2 14 6.5 12 6.5C10 6.5 8.5 5.2 8.5 3.5H6Z"
        fill={primaryColor}
        stroke="#E8ECF0"
        strokeWidth="1"
        strokeLinejoin="round"
      />

      {/* Dynamic Stripe Details masked inside base kit */}
      <g mask={`url(#${maskId})`}>
        {/* Vertical stripes in secondary color */}
        <rect x="9" y="3" width="1.8" height="18" fill={secondaryColor} opacity="0.85" />
        <rect x="13.2" y="3" width="1.8" height="18" fill={secondaryColor} opacity="0.85" />
        {/* Sleeves cuff highlight */}
        <path d="M2.2 6.8L3.3 9.8" stroke={secondaryColor} strokeWidth="1.2" />
        <path d="M21.8 6.8L20.7 9.8" stroke={secondaryColor} strokeWidth="1.2" />
      </g>

      {/* V-Neck/Collar line */}
      <path
        d="M8.5 3.5C8.5 5.2 10 6.5 12 6.5C14 6.5 15.5 5.2 15.5 3.5"
        stroke="#FFFFFF"
        strokeWidth="1.2"
        fill="none"
      />
    </svg>
  );
}
