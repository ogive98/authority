"use client";

import { useEffect } from "react";
import { useLocaleStore } from "@/stores/locale-store";

const PATCH_KEY = Symbol.for("authority.fetch-locale");

type PatchedWindow = Window & { [PATCH_KEY]?: true };

/**
 * Sends the active locale on every request so the API can answer in Italian
 * from one place instead of editing 380+ fetch call sites.
 */
export function ApiLocaleBridge() {
  useEffect(() => {
    const target = window as PatchedWindow;
    if (target[PATCH_KEY]) return;
    target[PATCH_KEY] = true;

    const original = window.fetch;
    window.fetch = function patchedFetch(input, init) {
      const headers = new Headers(
        init?.headers ??
          (input instanceof Request ? input.headers : undefined),
      );
      if (!headers.has("X-Authority-Locale")) {
        headers.set("X-Authority-Locale", useLocaleStore.getState().locale);
      }
      if (input instanceof Request) {
        return original.call(window, new Request(input, { headers }), init);
      }
      return original.call(window, input, { ...init, headers });
    };
  }, []);

  return null;
}
