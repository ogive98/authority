import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import localFont from "next/font/local";
import { ApiLocaleBridge } from "@/components/i18n/api-locale-bridge";
import { ItalianOverlay } from "@/components/i18n/italian-overlay";
import { LocaleHydrator } from "@/components/i18n/locale-hydrator";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { QueryProvider } from "@/components/providers/query-provider";
import { LOCALE_COOKIE, normalizeLocale } from "@/lib/i18n/locale";
import "./globals.css";
import "./fonts.css";
// Constitution d'interface v1.0 (UI-D-051) : tokens générés + pont pilote [data-constitution].
import "./constitution.css";
import "./constitution-pilot.css";

/** Geist — typographie du shell (UI-D-003). Self-hosted (latin, variable). */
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

/** Outfit — réservé à /login gelé (UI-D-006), jamais chargé si inutilisé. */
const outfit = localFont({
  src: [
    {
      path: "./fonts/outfit-latin-var.woff2",
      weight: "400 700",
      style: "normal",
    },
  ],
  variable: "--font-outfit",
  display: "swap",
});

/** Geist Mono — références techniques, montants alignés. Self-hosted (latin, variable). */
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

export async function generateMetadata(): Promise<Metadata> {
  const locale = normalizeLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return {
    title: "AUTHORITY",
    description:
      locale === "it" ? "ERP industriale modulare" : "ERP industriel modulaire",
    manifest: "/manifest-erp.json",
  };
}

export const viewport: Viewport = {
  themeColor: "#e9e9eb",
};

// Applique thème + densité + surface persistés avant la première peinture : le SSR
// est clair, donc sans ce script l'écran bascule en sombre après l'hydratation.
const THEME_BOOT_SCRIPT = `(function(){try{var raw=localStorage.getItem("authority-prefs");if(!raw)return;var parsed=JSON.parse(raw);var s=parsed.state||{};var root=document.documentElement;var t=s.theme;if(parsed.version<3||t!=="dark")t="light";root.setAttribute("data-theme",t);if(s.density)root.setAttribute("data-density",s.density);if(s.surfaceMode)root.setAttribute("data-surface",s.surfaceMode);}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = normalizeLocale((await cookies()).get(LOCALE_COOKIE)?.value);

  return (
    <html
      lang={locale}
      data-theme="light"
      data-surface="glass"
      className={`${geist.variable} ${outfit.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <LocaleHydrator />
        <ApiLocaleBridge />
        <ItalianOverlay />
        <QueryProvider>{children}</QueryProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
