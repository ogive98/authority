import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { JetBrains_Mono, Outfit } from "next/font/google";
import { ApiLocaleBridge } from "@/components/i18n/api-locale-bridge";
import { ItalianOverlay } from "@/components/i18n/italian-overlay";
import { LocaleHydrator } from "@/components/i18n/locale-hydrator";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { QueryProvider } from "@/components/providers/query-provider";
import { LOCALE_COOKIE, normalizeLocale } from "@/lib/i18n/locale";
import "./globals.css";
import "./fonts.css";

/** Aggressive modern UI sans — readable at ERP density (D160). */
const outfit = Outfit({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

/** Tabular amounts / codes. */
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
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
  themeColor: "#0b100e",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = normalizeLocale((await cookies()).get(LOCALE_COOKIE)?.value);

  return (
    <html
      lang={locale}
      data-theme="dark"
      data-surface="glass"
      className={`${outfit.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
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
