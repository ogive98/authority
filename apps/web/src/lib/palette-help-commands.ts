import type { ShellLocale } from "@/stores/locale-store";
import type { CommandItem } from "@/lib/command-catalog";
import { HELP_MODULES } from "@/lib/help-guide-catalog";

/**
 * Lazily imported by CommandPaletteHost so the full help guide catalog stays
 * out of the shell initial bundle.
 */
export function buildHelpCommands(locale: ShellLocale): CommandItem[] {
  const effectiveLocale: ShellLocale = locale === "it" ? "it" : "fr";
  const out: CommandItem[] = [];
  for (const mod of HELP_MODULES) {
    const title = mod.title[effectiveLocale] ?? mod.title.fr;
    mod.features.forEach((feature, index) => {
      const label = feature.name[effectiveLocale] ?? feature.name.fr;
      out.push({
        id: `help-${mod.id}-${index}`,
        label,
        group: "help",
        href: `/help#${mod.id}`,
        keywords: [title, mod.id],
      });
    });
  }
  return out;
}
