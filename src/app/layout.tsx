import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono, Special_Elite } from "next/font/google";
import NavBar, { NavBarFallback } from "@/components/ui/NavBar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Typewriter face for contact names on cards
const specialElite = Special_Elite({
  variable: "--font-special-elite",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ember — Keep the spark alive",
  description:
    "A spinning card file for PhDs and early-career professionals. Every connection starts with a spark. Ember keeps it lit.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${specialElite.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {/* NavBar reads the current URL to mark the active link */}
        <Suspense fallback={<NavBarFallback />}>
          <NavBar />
        </Suspense>
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
      </body>
    </html>
  );
}
