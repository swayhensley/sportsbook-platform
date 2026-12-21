import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        page: "var(--color-page)",
        topbar: "var(--color-topbar)",
        card: {
          DEFAULT: "var(--color-card)",
          hover: "var(--color-card-hover)",
        },
        odds: {
          bg: "var(--color-odds-bg)",
          text: "var(--color-odds-text)",
          active: "var(--color-odds-active)",
        },
        sidebar: "var(--color-sidebar)",
        elevated: "var(--color-surface-elevated)",
        input: "var(--color-input)",
        primary: {
          DEFAULT: "var(--color-primary)",
          light: "var(--color-primary-light)",
          dark: "var(--color-primary-dark)",
          muted: "var(--color-primary-muted)",
        },
        gold: {
          DEFAULT: "var(--color-gold)",
          light: "var(--color-gold-light)",
          muted: "var(--color-gold-muted)",
        },
        orange: {
          DEFAULT: "var(--color-orange)",
          light: "var(--color-orange-light)",
          dark: "var(--color-orange-dark)",
          muted: "var(--color-orange-muted)",
        },
        state: {
          green: "var(--color-green)",
          "green-muted": "var(--color-green-muted)",
          red: "var(--color-red)",
          "red-muted": "var(--color-red-muted)",
          orange: "var(--color-orange)",
          purple: "var(--color-purple)",
        },
        text: {
          DEFAULT: "var(--color-text)",
          secondary: "var(--color-text-secondary)",
          muted: "var(--color-text-muted)",
          disabled: "var(--color-text-disabled)",
        },
        border: {
          DEFAULT: "var(--color-border)",
          subtle: "var(--color-border-subtle)",
          strong: "var(--color-border-strong)",
        },
      },
      fontFamily: {
        heading: ["var(--font-heading)", "Sora", "sans-serif"],
        body: ["var(--font-body)", "DM Sans", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "monospace"],
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        pill: "var(--radius-pill)",
      },
      spacing: {
        sidebar: "var(--sidebar-width)",
        topbar: "var(--topbar-height)",
        betslip: "var(--betslip-width)",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        elevated: "var(--shadow-elevated)",
        "blue-glow": "var(--shadow-blue-glow)",
      },
      transitionTimingFunction: {
        "out-quart": "var(--ease-out-quart)",
      },
      transitionDuration: {
        fast: "var(--duration-fast)",
        normal: "var(--duration-normal)",
        slow: "var(--duration-slow)",
      },
      animation: {
        shimmer: "shimmer 1.5s infinite ease-in-out",
        "live-pulse": "live-pulse 2s infinite ease-in-out",
        "fade-in-up": "fade-in-up 350ms cubic-bezier(0.25, 1, 0.5, 1) both",
      },
    },
  },
  plugins: [],
};

export default config;
