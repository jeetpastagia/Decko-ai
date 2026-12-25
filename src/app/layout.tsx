import type { Metadata } from "next";
import { Caveat, DM_Sans, Inter, JetBrains_Mono, Lora, Manrope, Merriweather, Montserrat, Playfair_Display, Poppins, Source_Serif_4, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { ThemeSync } from "@/components/shell/ThemeSync";
import { SETTINGS_BOOT_SCRIPT } from "@/features/settings/boot";

// Self-hosted at build time by next/font (no runtime request to Google).
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif", display: "swap" });
// Extra fonts for the editor's font picker (src/slide-engine/fonts.ts). Not preloaded:
// the browser downloads one only when a slide uses it.
// (next/font needs literal options here, so no shared object/spread.)
const poppins = Poppins({ subsets: ["latin"], display: "swap", preload: false, weight: ["300", "400", "500", "600", "700", "800", "900"], variable: "--font-poppins" });
const montserrat = Montserrat({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-montserrat" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-space-grotesk" });
const playfair = Playfair_Display({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-playfair" });
const lora = Lora({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-lora" });
const merriweather = Merriweather({ subsets: ["latin"], display: "swap", preload: false, weight: ["300", "400", "700", "900"], variable: "--font-merriweather" });
const mono = JetBrains_Mono({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-mono" });
const caveat = Caveat({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-caveat" });
const fontVariables = [manrope, dmSans, inter, serif, poppins, montserrat, spaceGrotesk, playfair, lora, merriweather, mono, caveat].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  title: "Decko AI — Ideas, beautifully presented",
  description: "Turn your ideas into beautiful presentations with Decko AI."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The boot script may set data-ed-theme before React loads, hence suppressHydrationWarning.
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: SETTINGS_BOOT_SCRIPT }} /></head>
      <body><ThemeSync />{children}</body>
    </html>
  );
}
