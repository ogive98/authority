"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ACommandPalette } from "@/components/a/a-command-palette";
import { matchShortcut, type CommandItem } from "@/lib/command-catalog";
import { buildPaletteCatalog } from "@/lib/palette-catalog";
import { resolveActions } from "@/lib/action-registry";
import { useMeGrants } from "@/hooks/use-me-grants";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { useLicenseModuleKeys } from "@/hooks/use-license-modules";
import { useShellStore } from "@/stores/shell-store";
import { useLocaleStore } from "@/stores/locale-store";

/** Global Ctrl/Cmd+K + command shortcuts + palette host (Action Registry). */
export function CommandPaletteHost() {
  const open = useShellStore((s) => s.paletteOpen);
  const setPaletteOpen = useShellStore((s) => s.setPaletteOpen);
  const router = useRouter();
  const { data: registry } = useMeRegistry();
  const { moduleKeys: licenseModuleKeys } = useLicenseModuleKeys();
  const { grants } = useMeGrants();
  const locale = useLocaleStore((s) => s.locale);
  const forgeEnabled = registry.modules.some((m) => m.key === "forge");

  const allowed = useMemo(
    () =>
      resolveActions({
        registry,
        grants,
        context: "palette",
        locale,
      }),
    [registry, grants, locale],
  );

  const enabledModules = useMemo(
    () => new Set(registry.modules.map((m) => m.key)),
    [registry],
  );

  const [helpCommands, setHelpCommands] = useState<CommandItem[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void import("@/lib/palette-help-commands").then((mod) => {
      if (!cancelled) setHelpCommands(mod.buildHelpCommands(locale));
    });
    return () => {
      cancelled = true;
    };
  }, [open, locale]);

  const catalog = useMemo(
    () =>
      buildPaletteCatalog({
        locale,
        registry: registry ?? null,
        licenseModuleKeys,
        extra: helpCommands,
      }),
    [locale, registry, licenseModuleKeys, helpCommands],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(!useShellStore.getState().paletteOpen);
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        target?.isContentEditable
      ) {
        return;
      }

      for (const item of allowed) {
        if (!item.shortcut || !matchShortcut(e, item.shortcut)) continue;
        e.preventDefault();
        if (item.id === "act-theme") {
          const cur =
            document.documentElement.getAttribute("data-theme") === "light"
              ? "light"
              : "dark";
          document.documentElement.setAttribute(
            "data-theme",
            cur === "dark" ? "light" : "dark",
          );
          return;
        }
        if (item.href) {
          router.push(item.href);
        }
        return;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPaletteOpen, router, allowed]);

  return (
    <ACommandPalette
      open={open}
      onOpenChange={setPaletteOpen}
      grants={grants}
      enabledModules={enabledModules}
      forgeEnabled={forgeEnabled}
      catalog={catalog}
    />
  );
}
