"use client";

import { useEffect, useLayoutEffect } from "react";
import { useLocaleStore } from "@/stores/locale-store";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Applies the persisted locale after hydration. The store hydrates from
 * localStorage synchronously, which would otherwise render a different
 * language than the server HTML and break hydration.
 */
export function LocaleHydrator() {
  useIsomorphicLayoutEffect(() => {
    void useLocaleStore.persist.rehydrate();
  }, []);
  return null;
}
