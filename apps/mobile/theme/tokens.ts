/**
 * Sportsbook Platform brand tokens — MIRROR.
 *
 * ┌────────────────────────────────────────────────────────────────────────┐
 * │ CANONICAL SOURCE: apps/web/app/globals.css (`:root` custom properties).  │
 * │ This file is a hand-mirror of those values for React Native / NativeWind, │
 * │ which cannot consume web CSS custom properties at build time.            │
 * │ If a token changes in globals.css, change it here too. A shared tokens   │
 * │ package (single source for web + mobile) is the eventual target but is   │
 * │ out of scope for the scaffold (ADR-0008 keeps extraction as its own PR). │
 * └────────────────────────────────────────────────────────────────────────┘
 *
 * Token NAMES here match the web CSS variable names (minus the `--color-`
 * prefix) so the two systems stay legibly in step.
 */
export const tokens = {
  color: {
    page: "#F5F7FA", // --color-page
    topbar: "#2B3990", // --color-topbar  (Navy brand header)
    sidebar: "#FFFFFF", // --color-sidebar
    card: "#FFFFFF", // --color-card
    cardBorder: "#E8ECF0", // --color-card-border
    divider: "#E8ECF0", // --color-divider

    textPrimary: "#0D1117", // --color-text-primary
    textSecondary: "#4A5568", // --color-text-secondary
    textMuted: "#94A3B8", // --color-text-muted
    textOnNavy: "#FFFFFF", // --color-text-on-navy

    primaryCta: "#0255F8", // --color-primary-cta  (Electric blue)
    primaryCtaHover: "#0244D4", // --color-primary-cta-hover
    secondaryCta: "#F26522", // --color-secondary-cta  (Orange)
    secondaryCtaHover: "#D4561C", // --color-secondary-cta-hover

    liveGreen: "#16A34A", // --color-live-green
    winGold: "#D4A843", // --color-win-gold
    errorRed: "#DC2626", // --color-error-red

    oddsBg: "#F0F4FF", // --color-odds-bg
    oddsText: "#2B3990", // --color-odds-text
    oddsActive: "#0255F8", // --color-odds-active
  },
  radius: {
    sm: 6, // --radius-sm  (0.375rem)
    md: 10, // --radius-md  (0.625rem)
    lg: 14, // --radius-lg  (0.875rem)
    xl: 16, // --radius-xl  (1rem)
    pill: 9999, // --radius-pill
  },
  /**
   * Font FAMILY keys — the loaded font names (see app/_layout.tsx expo-font map).
   * `mono` (JetBrains Mono) is LAW on every numeric value in the app, exactly as
   * on web (CLAUDE.md §7). Use the `<Mono>` component or `font-mono` class.
   */
  font: {
    heading: "Sora_600SemiBold", // display  → --font-heading
    body: "DMSans_400Regular", // body     → --font-body
    mono: "JetBrainsMono_500Medium", // numerics → --font-mono  (LAW)
  },
} as const;

export type BrandTokens = typeof tokens;
