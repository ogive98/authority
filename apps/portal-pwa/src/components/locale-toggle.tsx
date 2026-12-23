"use client";

import { useLocaleStore } from "@/stores/locale-store";

/** Language switch for the standalone portal build (IT default, FR on demand). */
export function LocaleToggle() {
  const locale = useLocaleStore((s) => s.locale);
  const toggleLocale = useLocaleStore((s) => s.toggleLocale);

  return (
    <button
      type="button"
      onClick={toggleLocale}
      title="Lingua / Langue"
      aria-label="Lingua / Langue"
      className="fixed right-3 bottom-3 z-50 rounded-full border border-a-border-subtle bg-a-surface-2/90 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-a-fg-muted backdrop-blur transition-colors hover:text-a-fg"
    >
      {locale}
    </button>
  );
}
