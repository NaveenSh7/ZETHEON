import type { Metadata, Viewport } from "next";
import { Anek_Latin, Newsreader } from "next/font/google";
import { Suspense } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { VisitCounter } from "@/components/visit-counter";
import { DEFAULT_THEME, savedThemeScript } from "@/lib/theme";
import "./globals.css";

const anek = Anek_Latin({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-anek",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  style: "italic",
  variable: "--font-newsreader",
});

export const metadata: Metadata = {
  title: { default: "Zetheon: discover the living world", template: "%s | Zetheon" },
  description:
    "Explore wildlife sightings across India on a map, learn about the species around you, and share what you find.",
};

export const viewport: Viewport = { themeColor: DEFAULT_THEME.toolbar };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-IN"
      className={`${anek.variable} ${newsreader.variable} antialiased`}
      data-theme={DEFAULT_THEME.id}
      // The script below swaps in a theme picked on the settings page before React starts.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: savedThemeScript }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-control focus:bg-raised focus:px-4 focus:py-2 focus:text-ink"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <SiteFooter />
        {/* Reads the page's address, which some pages only know once someone asks for them. */}
        <Suspense fallback={null}>
          <VisitCounter />
        </Suspense>
      </body>
    </html>
  );
}
