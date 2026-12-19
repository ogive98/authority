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

/** Inter — typographie du shell (direction « Signal », révision 4). Self-hosted (latin). */
const inter = localFont({
  src: [
    {
      path: "./fonts/inter-latin-var.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-sans",
  display: "swap",
});

/** Repli si Inter ne charge pas. Self-hosted (latin). */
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

/** Tabular amounts / codes. Self-hosted (latin). */
const jetbrainsMono = localFont({
  src: [
    {
      path: "./fonts/jetbrains-mono-latin-var.woff2",
      weight: "400 500",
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
  themeColor: "#e9e9e9",
};

// Applique thème + palette persistés avant la première peinture : le SSR est clair,
// donc sans ce script l'écran bascule en sombre après l'hydratation.
const THEME_BOOT_SCRIPT = `(function(){try{var raw=localStorage.getItem("authority-prefs");if(!raw)return;var parsed=JSON.parse(raw);var s=parsed.state||{};var root=document.documentElement;var t=s.theme;if(parsed.version<3||t!=="dark")t="light";root.setAttribute("data-theme",t);var p=s.palette;if(p!=="citrus"&&p!=="lagoon"&&p!=="berry")p="spectrum";root.setAttribute("data-palette",p);if(s.density)root.setAttribute("data-density",s.density);if(s.surfaceMode)root.setAttribute("data-surface",s.surfaceMode);}catch(e){}})();`;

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
      data-palette="spectrum"
      data-surface="glass"
      className={`${inter.variable} ${outfit.variable} ${jetbrainsMono.variable}`}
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
