import { useCallback, useEffect, useState } from "react";

export type XLocale = "it" | "fr";

const STORAGE_KEY = "authority-x-locale";

function readLocale(): XLocale {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "it" ? "it" : "fr";
  } catch {
    return "fr";
  }
}

/** Locale header for direct API calls (errors come back translated). */
export function xLocaleHeaders(): Record<string, string> {
  return { "X-Authority-Locale": readLocale() };
}

/** AUTHORITY X locale — French by default (ERP default), Italian on demand. */
export function useXLocale() {
  const [locale, setLocale] = useState<XLocale>(readLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      window.localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Storage can be blocked in hardened Electron profiles.
    }
  }, [locale]);

  const toggle = useCallback(() => {
    setLocale((current) => (current === "it" ? "fr" : "it"));
  }, []);

  return { locale, toggle };
}
