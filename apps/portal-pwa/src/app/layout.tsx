import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Outfit } from "next/font/google";
import { ApiLocaleBridge } from "@/components/i18n/api-locale-bridge";
import { ItalianOverlay } from "@/components/i18n/italian-overlay";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { LocaleToggle } from "@pwa/components/locale-toggle";
import "./globals-pwa.css";

const outfit = Outfit({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "AUTHORITY — Portails",
  description: "Portails AUTHORITY installables (employés et clients).",
};

export const viewport: Viewport = {
  themeColor: "#14161a",
};

export default function PwaRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="it"
      data-theme="dark"
      data-surface="ghost"
      className={`${outfit.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        {/* Script synchrone : doit s'exécuter avant les chunks Next pour que
            window.AUTHORITY_API_ORIGIN soit lisible au chargement des libs. */}
        <script src="/api-origin.js" />
        <ApiLocaleBridge />
        <ItalianOverlay />
        <LocaleToggle />
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
