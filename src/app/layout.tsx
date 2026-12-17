import type { Metadata } from "next";
import { DM_Sans, Inter, Manrope, Source_Serif_4 } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font (no runtime request to Google).
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif", display: "swap" });

export const metadata: Metadata = {
  title: "Decko AI — Ideas, beautifully presented",
  description: "Turn your ideas into beautiful presentations with Decko AI."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${manrope.variable} ${dmSans.variable} ${inter.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
