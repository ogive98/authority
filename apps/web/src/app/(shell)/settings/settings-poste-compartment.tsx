"use client";

import { AButton } from "@/components/a";
import { AuthorityXPairPanel } from "@/components/settings/authority-x-pair-panel";
import { NotifPrefsPanel } from "@/components/settings/notif-prefs-panel";
import { PrefsConnectivityPanel } from "@/components/settings/prefs-connectivity-panel";
import { PrefsRemoteAccessPanel } from "@/components/settings/prefs-remote-access-panel";
import { PrefsToggleRow } from "@/components/settings/prefs-toggle-row";
import { SmartActionsPrefsPanel } from "@/components/settings/smart-actions-prefs-panel";
import { ThunderAlertsPrefsPanel } from "@/components/settings/thunder-alerts-prefs-panel";
import { softPanel } from "@/lib/d294-ui";
import type { ShellLocale } from "@/stores/locale-store";
import type { Density, SurfaceMode, ThemeMode } from "@/stores/prefs-store";

const SURFACE_LABELS: Record<SurfaceMode, string> = {
  glass: "Verre",
  solid: "Solid",
  minimal: "Minimal",
};

type Props = {
  theme: ThemeMode;
  locale: ShellLocale;
  density: Density;
  surfaceMode: SurfaceMode;
  sidebarAutoCollapseSec: number;
  setSidebarAutoCollapseSec: (sec: number) => void;
  setSurfaceMode: (mode: SurfaceMode) => void;
  onThemeChange: (next: ThemeMode) => void;
  onLocaleChange: (next: ShellLocale) => void;
  onDensityChange: (next: Density) => void;
  onOpenUpdates: () => void;
};

/** Compartiment « poste » — thème, langue, densité, surface, sidebar et panneaux poste. */
export function SettingsPosteCompartment({
  theme,
  locale,
  density,
  surfaceMode,
  sidebarAutoCollapseSec,
  setSidebarAutoCollapseSec,
  setSurfaceMode,
  onThemeChange,
  onLocaleChange,
  onDensityChange,
  onOpenUpdates,
}: Props) {
  return (
    <section className={`${softPanel} max-w-xl`}>
      <div>
        <p className="mb-2 text-[length:var(--a-text-sm)] font-medium text-a-accent">
          Thème
        </p>
        <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Dark et light sont tous deux de première classe — même
          contrôle que le switch du header. Persisté par poste via{" "}
          <span className="a-mono">ui.theme</span>.
        </p>
        <div className="flex gap-2">
          <AButton
            type="button"
            size="sm"
            variant={theme === "dark" ? "primary" : "secondary"}
            onClick={() => onThemeChange("dark")}
          >
            Sombre
          </AButton>
          <AButton
            type="button"
            size="sm"
            variant={theme === "light" ? "primary" : "secondary"}
            onClick={() => onThemeChange("light")}
          >
            Clair
          </AButton>
        </div>
      </div>
      <div>
        <p className="mb-2 text-[length:var(--a-text-sm)] font-medium text-a-accent">
          Langue de l’interface
        </p>
        <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Traduction de l’habillage (menu, header, préférences) — même
          contrôle que l’icône globe. Persisté par poste via{" "}
          <span className="a-mono">ui.locale</span>.
        </p>
        <div className="flex gap-2">
          <AButton
            type="button"
            size="sm"
            variant={locale === "fr" ? "primary" : "secondary"}
            onClick={() => onLocaleChange("fr")}
          >
            Français
          </AButton>
          <AButton
            type="button"
            size="sm"
            variant={locale === "it" ? "primary" : "secondary"}
            onClick={() => onLocaleChange("it")}
          >
            Italiano
          </AButton>
        </div>
      </div>
      <div>
        <p className="mb-2 text-[length:var(--a-text-sm)] font-medium text-a-accent">
          Densité
        </p>
        <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Compact resserre uniquement les lignes de tableaux — le
          chrome (header, sidebar, titres) ne bouge pas. Persisté via{" "}
          <span className="a-mono">ui.density</span>.
        </p>
        <div className="flex gap-2">
          <AButton
            type="button"
            size="sm"
            variant={
              density === "comfortable" ? "primary" : "secondary"
            }
            onClick={() => onDensityChange("comfortable")}
          >
            Confortable
          </AButton>
          <AButton
            type="button"
            size="sm"
            variant={density === "compact" ? "primary" : "secondary"}
            onClick={() => onDensityChange("compact")}
          >
            Compact
          </AButton>
          <AButton
            type="button"
            size="sm"
            variant={density === "spacious" ? "primary" : "secondary"}
            onClick={() => onDensityChange("spacious")}
          >
            Spacieux
          </AButton>
        </div>
      </div>
      <div>
        <p className="mb-2 text-[length:var(--a-text-sm)] font-medium text-a-fg">
          Surface
        </p>
        <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Densité visuelle du chrome (aussi dans le Smart Action
          Dock).
        </p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              "glass",
              "solid",
              "minimal",
            ] as const satisfies readonly SurfaceMode[]
          ).map((id) => (
            <AButton
              key={id}
              type="button"
              size="sm"
              variant={surfaceMode === id ? "primary" : "secondary"}
              onClick={() => setSurfaceMode(id)}
            >
              {SURFACE_LABELS[id]}
            </AButton>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-[length:var(--a-text-sm)] font-medium text-a-accent">
          Sidebar — auto-réduction
        </p>
        <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Réduit le menu latéral après N secondes sans survol. 0 =
          désactivé (bouton panneau uniquement). Défaut : 10 s.
        </p>
        <PrefsToggleRow
          title="Auto-réduction"
          description="Active le repli automatique de la sidebar."
          checked={sidebarAutoCollapseSec > 0}
          onCheckedChange={(on) =>
            setSidebarAutoCollapseSec(on ? 10 : 0)
          }
        />
        {sidebarAutoCollapseSec > 0 ? (
          <label className="mt-2 flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
            <span>Délai</span>
            <input
              type="number"
              min={1}
              max={120}
              value={sidebarAutoCollapseSec}
              onChange={(e) =>
                setSidebarAutoCollapseSec(
                  Number.parseInt(e.target.value || "10", 10),
                )
              }
              className="a-mono w-16 rounded-lg bg-a-surface-3 px-2 py-1.5 text-[13px] text-a-fg outline-none focus:ring-2 focus:ring-a-accent/30"
            />
            <span>s</span>
          </label>
        ) : null}
      </div>
      <div className="space-y-3 border-t border-[color:var(--a-border-subtle)] pt-4">
        <SmartActionsPrefsPanel />
      </div>
      <div className="space-y-3 border-t border-[color:var(--a-border-subtle)] pt-4">
        <ThunderAlertsPrefsPanel />
      </div>
      <div className="space-y-3 border-t border-[color:var(--a-border-subtle)] pt-4">
        <AuthorityXPairPanel />
      </div>
      <div className="space-y-3 border-t border-[color:var(--a-border-subtle)] pt-4">
        <PrefsConnectivityPanel
          onOpenUpdates={onOpenUpdates}
        />
      </div>
      <div className="space-y-3 border-t border-[color:var(--a-border-subtle)] pt-4">
        <PrefsRemoteAccessPanel />
      </div>
      <div className="space-y-3 border-t border-transparent pt-4">
        <NotifPrefsPanel />
      </div>
    </section>
  );
}
