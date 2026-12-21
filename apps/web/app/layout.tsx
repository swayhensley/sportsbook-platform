import type { Metadata, Viewport } from "next";
import { sora, dmSans, jetbrainsMono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Sportsbook Platform — Premium Sports Betting & Casino",
    template: "%s | Sportsbook Platform",
  },
  description:
    "Kenya's premium sportsbook and casino platform. Live sports betting, virtual games, crash games, slots, and live casino. Deposit instantly with M-Pesa.",
  keywords: [
    "sports betting",
    "casino",
    "Kenya",
    "M-Pesa",
    "live betting",
    "Sportsbook Platform",
    "virtual sports",
    "crash games",
    "aviator",
  ],
  openGraph: {
    type: "website",
    locale: "en_KE",
    siteName: "Sportsbook Platform",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#0A0A0F",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

import Providers from "./providers";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${sora.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="bg-page text-text font-body antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
