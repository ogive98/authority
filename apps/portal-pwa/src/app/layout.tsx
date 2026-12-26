import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ApiLocaleBridge } from "@/components/i18n/api-locale-bridge";
import { ItalianOverlay } from "@/components/i18n/italian-overlay";
import { LocaleHydrator } from "@/components/i18n/locale-hydrator";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { LocaleToggle } from "@pwa/components/locale-toggle";
import "./globals-pwa.css";

const geist = localFont({
  src: [
    {
      path: "./fonts/geist-latin-var.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-sans",
  display: "swap",
});

const geistMono = localFont({
  src: [
    {
      path: "./fonts/geist-mono-latin-var.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AUTHORITY — Portails",
  description: "Portails AUTHORITY installables (employés et clients).",
};

export const viewport: Viewport = {
  themeColor: "#e9e9eb",
};

export default function PwaRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      data-pwa="1"
      data-theme="light"
      data-surface="glass"
      className={`${geist.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        {/* Script synchrone : doit s'exécuter avant les chunks Next pour que
            window.AUTHORITY_API_ORIGIN soit lisible au chargement des libs. */}
        <script src="/api-origin.js" />
        <LocaleHydrator />
        <ApiLocaleBridge />
        <ItalianOverlay />
        {/* Constitution d'interface v1.0 (UI-D-058) : porte [data-constitution]
            sur un descendant de html (comme le shell web) pour que le remappage
            des tokens gagne sur l'héritage du thème legacy, sans conflit de
            spécificité avec [data-theme][data-surface] posé sur html. */}
        <div data-constitution="" className="contents">
          <LocaleToggle />
          {children}
        </div>
        <PwaRegister />
      </body>
    </html>
  );
}
