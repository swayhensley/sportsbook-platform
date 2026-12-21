/** @type {import('tailwindcss').Config} */
// NativeWind (Tailwind CSS v3) config.
//
// Colors/fonts below mirror `theme/tokens.ts`, which mirrors
// apps/web/app/globals.css — the CANONICAL brand source. Tailwind config must be
// static, so the values are inlined here; keep them in step with tokens.ts.
module.exports = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        page: "#F5F7FA",
        topbar: "#2B3990",
        card: { DEFAULT: "#FFFFFF", border: "#E8ECF0" },
        primary: { DEFAULT: "#0255F8", hover: "#0244D4" },
        orange: { DEFAULT: "#F26522", hover: "#D4561C" },
        gold: "#D4A843",
        state: { green: "#16A34A", red: "#DC2626" },
        odds: { bg: "#F0F4FF", text: "#2B3990", active: "#0255F8" },
        text: {
          DEFAULT: "#0D1117",
          secondary: "#4A5568",
          muted: "#94A3B8",
          "on-navy": "#FFFFFF",
        },
      },
      fontFamily: {
        // JetBrains Mono on ALL numerics is LAW (CLAUDE.md §7).
        heading: ["Sora_600SemiBold"],
        body: ["DMSans_400Regular"],
        mono: ["JetBrainsMono_500Medium"],
      },
      borderRadius: {
        sm: "6px",
        md: "10px",
        lg: "14px",
        xl: "16px",
        pill: "9999px",
      },
    },
  },
  plugins: [],
};
