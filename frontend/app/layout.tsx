import type { Metadata, Viewport } from "next";
import Ambient from "@/components/Ambient";
import Dock from "@/components/Dock";
import WarmUp from "@/components/WarmUp";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ArthSahayak: scam checker and spending helper for students",
    template: "%s | ArthSahayak",
  },
  description:
    "Paste a job offer or message to see if it's a scam, and find cheaper options before you buy. Built for students.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#383b34",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-full focus:bg-paper focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-ink"
        >
          Skip to content
        </a>
        <WarmUp />
        <Ambient />
        <Dock />
        <main id="main" className="page-fit relative z-10 mx-auto w-full max-w-5xl px-5 sm:px-8">
          {children}
        </main>
      </body>
    </html>
  );
}
