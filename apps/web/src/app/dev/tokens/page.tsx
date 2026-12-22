import Link from "next/link";
import { ArrowLeft, ArrowRight, Bell, Check } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { ADevGateActions } from "@/components/a/a-dev-page";
import { AScreenHeader } from "@/components/a/a-screen-header";

export const metadata = {
  title: "Tokens — AUTHORITY Graphite",
  description: "Design tokens Graphite (clair + sombre) — vitrine du référentiel",
};

const NAV = [
  { label: "Tokens", active: true },
  { label: "Surfaces", active: false },
  { label: "Typo", active: false },
  { label: "Sémantique", active: false },
] as const;

const SURFACES = [
  { key: "1", role: "Canvas" },
  { key: "2", role: "Card" },
  { key: "3", role: "Raised" },
  { key: "4", role: "Hover" },
  { key: "5", role: "Highest" },
] as const;

const SEMANTIC = [
  { key: "accent", fg: "accent-fg", label: "Accent (lime)" },
  { key: "success", fg: "success-fg", label: "Success" },
  { key: "warning", fg: "warning-fg", label: "Warning" },
  { key: "danger", fg: "danger-fg", label: "Danger" },
  { key: "info", fg: "info-fg", label: "Info (cyan)" },
  { key: "spectre", fg: "spectre-fg", label: "Neutre" },
] as const;

const PRIMITIVES = [
  { v: "--g-graphite-950", label: "950" },
  { v: "--g-graphite-900", label: "900" },
  { v: "--g-graphite-850", label: "850" },
  { v: "--g-graphite-800", label: "800" },
  { v: "--g-graphite-700", label: "700" },
  { v: "--g-graphite-300", label: "300" },
  { v: "--g-graphite-150", label: "150" },
  { v: "--g-graphite-50", label: "50" },
  { v: "--g-graphite-0", label: "0" },
  { v: "--g-lime-400", label: "lime 400" },
  { v: "--g-lime-600", label: "lime 600" },
  { v: "--g-cyan-400", label: "cyan 400" },
  { v: "--g-cyan-700", label: "cyan 700" },
] as const;

const TEXT = ["xs", "sm", "md", "lg", "xl", "2xl"] as const;
const SPACES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const RADII = ["sm", "md", "lg"] as const;

function KpiCard({
  label,
  value,
  delta,
  deltaTone,
}: {
  label: string;
  value: string;
  delta: string;
  deltaTone: "success" | "warning" | "danger";
}) {
  const tone =
    deltaTone === "success"
      ? "var(--a-success)"
      : deltaTone === "warning"
        ? "var(--a-warning)"
        : "var(--a-danger)";

  return (
    <article className="a-card p-[var(--a-space-5)]">
      <div className="flex items-start justify-between gap-3">
        <div
          className="flex h-8 w-8 items-center justify-center border text-[length:var(--a-text-xs)] text-a-fg-muted"
          style={{
            borderColor: "var(--a-border-subtle)",
            background: "var(--a-surface-3)",
            borderRadius: "var(--a-radius-sm)",
          }}
          aria-hidden
        >
          ·
        </div>
        <span
          className="a-mono text-[length:var(--a-text-xs)] font-medium"
          style={{ color: tone }}
        >
          {delta}
        </span>
      </div>
      <p className="mt-4 text-[length:var(--a-text-sm)] text-a-fg-muted">{label}</p>
      <p className="a-mono a-tabular mt-1 text-[length:var(--a-text-2xl)] font-medium tracking-tight">
        {value}
      </p>
    </article>
  );
}

export default function DevTokensPage() {
  return (
    <div className="flex min-h-screen bg-a-surface-1 text-a-fg">
      {/* Sidebar */}
      <aside
        className="sticky top-0 hidden h-screen shrink-0 flex-col border-r border-a-border-subtle bg-a-surface-1 md:flex"
        style={{ width: "var(--a-sidebar-width)" }}
      >
        <div className="flex items-center gap-3 px-[var(--a-space-5)] py-[var(--a-space-5)]">
          <div
            className="flex h-8 w-8 items-center justify-center border text-[length:var(--a-text-sm)] font-medium"
            style={{
              borderColor: "var(--a-border-strong)",
              background: "var(--a-surface-2)",
              color: "var(--a-fg)",
              borderRadius: "var(--a-radius-sm)",
            }}
          >
            A
          </div>
          <div>
            <p className="text-[length:var(--a-text-md)] font-medium tracking-tight">
              AUTHORITY
            </p>
            <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Graphite · tokens
            </p>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1 px-[var(--a-space-3)] py-[var(--a-space-2)]">
          {NAV.map((item) => (
            <div
              key={item.label}
              className="relative flex items-center gap-3 rounded-[var(--a-radius-md)] px-3 py-2.5 text-[length:var(--a-text-sm)]"
              style={
                item.active
                  ? {
                      background: "var(--a-surface-3)",
                      color: "var(--a-fg)",
                    }
                  : { color: "var(--a-fg-muted)" }
              }
            >
              {item.active ? (
                <span
                  className="absolute top-1/2 left-0 h-4 w-px -translate-y-1/2"
                  style={{ background: "var(--a-accent)" }}
                  aria-hidden
                />
              ) : null}
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  background: item.active
                    ? "var(--a-accent)"
                    : "var(--a-fg-subtle)",
                }}
                aria-hidden
              />
              {item.label}
            </div>
          ))}
        </nav>

        <div className="mt-auto space-y-3 border-t border-a-border-subtle p-[var(--a-space-4)]">
          <div className="a-lightning rounded-[var(--a-radius-md)] p-3">
            <p className="text-[length:var(--a-text-sm)] font-medium">Lightning</p>
            <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
              Blur faible — interdit TND / stock / DLC
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-[length:var(--a-text-sm)] text-a-fg-muted hover:text-a-accent"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Accueil
          </Link>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <AScreenHeader
          title="Design tokens"
          description="Graphite · lime · cyan — Premium Glass Graphite (clair / sombre)"
          sticky
          actions={
            <ADevGateActions
              extra={
                <AButton
                  type="button"
                  size="sm"
                  className="hidden sm:inline-flex"
                >
                  Valider UI-01
                </AButton>
              }
            />
          }
        />

        <main className="flex-1 space-y-[var(--a-space-6)] px-[var(--a-space-6)] py-[var(--a-space-6)]">
          {/* KPI strip — comfort sample */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Chiffre d’affaires"
              value="124 560,00 TND"
              delta="+12,4 %"
              deltaTone="success"
            />
            <KpiCard
              label="Stock fromage"
              value="12 450,000 kg"
              delta="−2,1 %"
              deltaTone="warning"
            />
            <KpiCard
              label="Lots ouverts"
              value="42"
              delta="+3"
              deltaTone="success"
            />
            <KpiCard
              label="DLC < 7 j"
              value="8"
              delta="critique"
              deltaTone="danger"
            />
          </section>

          <div className="grid gap-4 lg:grid-cols-5">
            {/* Surfaces ladder */}
            <section className="a-card space-y-4 p-[var(--a-space-5)] lg:col-span-3">
              <div>
                <h2 className="text-[length:var(--a-text-lg)] font-medium">
                  Surfaces
                </h2>
                <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Échelle canvas → highest — contraste lisible entre étapes
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-5">
                {SURFACES.map((s) => (
                  <div
                    key={s.key}
                    className="flex min-h-24 flex-col justify-between rounded-[var(--a-radius-md)] border p-3"
                    style={{
                      background: `var(--a-surface-${s.key})`,
                      borderColor: "var(--a-border-subtle)",
                    }}
                  >
                    <span className="text-[length:var(--a-text-sm)] font-medium">
                      {s.role}
                    </span>
                    <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      surface-{s.key}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Accent + cyan + neutre */}
            <section className="a-card space-y-4 p-[var(--a-space-5)] lg:col-span-2">
              <div>
                <h2 className="text-[length:var(--a-text-lg)] font-medium">
                  Accent lime, cyan & neutre
                </h2>
                <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Accent fonctionnel unique · cyan information · neutre hérité
                </p>
              </div>
              <button
                type="button"
                className="w-full rounded-[var(--a-radius-md)] px-4 py-3 text-left font-medium"
                style={{
                  background: "var(--a-accent)",
                  color: "var(--a-accent-fg)",
                }}
              >
                Primary CTA
                <span className="mt-1 block a-mono text-[length:var(--a-text-xs)] opacity-80">
                  --a-accent → hover --a-accent-hover
                </span>
              </button>
              <div className="grid grid-cols-2 gap-3">
                <div
                  className="rounded-[var(--a-radius-md)] px-3 py-3"
                  style={{
                    background: "var(--a-lime)",
                    color: "#141416",
                  }}
                >
                  <p className="text-[length:var(--a-text-sm)] font-medium">
                    Lime repère
                  </p>
                  <p className="a-mono mt-1 text-[length:var(--a-text-xs)] opacity-80">
                    --a-lime
                  </p>
                </div>
                <div
                  className="rounded-[var(--a-radius-md)] px-3 py-3"
                  style={{
                    background: "var(--a-info)",
                    color: "var(--a-info-fg)",
                  }}
                >
                  <p className="text-[length:var(--a-text-sm)] font-medium">
                    Cyan information
                  </p>
                  <p className="a-mono mt-1 text-[length:var(--a-text-xs)] opacity-80">
                    --a-info
                  </p>
                </div>
              </div>
              <div
                className="rounded-[var(--a-radius-md)] border p-4"
                style={{
                  background: "var(--a-spectre-muted)",
                  borderColor: "var(--a-border-subtle)",
                  color: "var(--a-fg)",
                }}
              >
                <p className="font-medium">Neutre (ex-SPECTRE)</p>
                <p className="mt-1 text-[length:var(--a-text-xs)] opacity-80">
                  Badges et bannières neutres — pas de couleur d’accent
                </p>
              </div>
              <button
                type="button"
                className="w-full rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-3 px-4 py-3 text-left"
              >
                Focus-visible (Tab)
                <span className="mt-1 block a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  --a-focus-ring
                </span>
              </button>
            </section>
          </div>

          {/* Premium Glass */}
          <section className="a-card space-y-4 p-[var(--a-space-5)]">
            <div>
              <h2 className="text-[length:var(--a-text-lg)] font-medium">
                Premium Glass
              </h2>
              <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                Surfaces flottantes uniquement — verre graphite clair / sombre,
                repli opaque si flou non supporté ou transparence réduite
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="a-glass-tile p-4">
                <p className="text-[length:var(--a-text-sm)] font-medium">
                  Verre tuile
                </p>
                <p className="a-mono mt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  .a-glass-tile · sans flou
                </p>
                <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Accueil — texte muted AA sur dégradé
                </p>
              </div>
              <div className="a-glass-strong rounded-[var(--a-radius-lg)] p-4">
                <p className="text-[length:var(--a-text-sm)] font-medium">
                  Verre strong
                </p>
                <p className="a-mono mt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  .a-glass-strong · blur-strong
                </p>
                <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Dialogues, menus, panneaux
                </p>
              </div>
              <div className="a-glass rounded-[var(--a-radius-lg)] p-4">
                <p className="text-[length:var(--a-text-sm)] font-medium">
                  Verre standard
                </p>
                <p className="a-mono mt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  .a-glass · blur
                </p>
                <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Coque plate uniquement
                </p>
              </div>
              <div className="flex flex-col gap-3">
                <span className="a-pill inline-flex items-center gap-2 self-start rounded-full px-3 py-1.5 text-[length:var(--a-text-xs)] font-medium text-a-fg">
                  Pilule verre
                  <span className="a-mono text-a-fg-subtle">.a-pill</span>
                </span>
                <div className="relative grid min-h-20 place-items-center overflow-hidden rounded-[var(--a-radius-md)] bg-a-surface-3 p-3">
                  <span className="absolute inset-0 grid place-items-center text-[length:var(--a-text-xs)] text-a-fg-muted">
                    Contenu derrière
                  </span>
                  <div className="a-glass-veil absolute inset-0" aria-hidden />
                  <span className="a-glass-strong relative rounded-[var(--a-radius-sm)] px-3 py-1.5 text-[length:var(--a-text-xs)] text-a-fg">
                    Voile + strong
                  </span>
                </div>
              </div>
            </div>
            <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
              --a-glass-bg · --a-glass-bg-strong · --a-glass-border(-strong) ·
              --a-glass-blur(-strong/-veil) · --a-glass-saturate ·
              --a-glass-highlight · --a-shadow-glass(-tile) ·
              --a-glass-fallback · --a-glass-veil(-solid)
            </p>
          </section>

          {/* Primitives Graphite */}
          <section className="a-card space-y-4 p-[var(--a-space-5)]">
            <div>
              <h2 className="text-[length:var(--a-text-lg)] font-medium">
                Primitives Graphite
              </h2>
              <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                Couche 1 (--g-*) — échelle graphite, lime fonctionnel, cyan secondaire
              </p>
            </div>
            <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
              {PRIMITIVES.map((p) => (
                <div key={p.v} className="space-y-1.5">
                  <div
                    className="h-12 rounded-[var(--a-radius-sm)] border border-a-border-subtle"
                    style={{ background: `var(${p.v})` }}
                  />
                  <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    {p.label}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Semantic + typo */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="a-card space-y-4 p-[var(--a-space-5)]">
              <div>
                <h2 className="text-[length:var(--a-text-lg)] font-medium">
                  Sémantique
                </h2>
                <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Badges statut — lisibles sur canvas sombre
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {SEMANTIC.map((s) => (
                  <div
                    key={s.key}
                    className="rounded-[var(--a-radius-md)] px-3 py-3"
                    style={{
                      background: `var(--a-${s.key})`,
                      color: `var(--a-${s.fg})`,
                    }}
                  >
                    <p className="text-[length:var(--a-text-sm)] font-medium">
                      {s.label}
                    </p>
                    <p className="a-mono mt-1 text-[length:var(--a-text-xs)] opacity-80">
                      --a-{s.key}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="a-card space-y-4 p-[var(--a-space-5)]">
              <div>
                <h2 className="text-[length:var(--a-text-lg)] font-medium">
                  Typographie
                </h2>
                <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Geist + Geist Mono · auto-hébergées · tabular nums (Lot 3)
                </p>
              </div>
              <div className="space-y-1">
                {TEXT.map((t) => (
                  <p
                    key={t}
                    className="flex items-baseline justify-between gap-4 border-b border-a-border-subtle py-1.5 last:border-0"
                    style={{ fontSize: `var(--a-text-${t})` }}
                  >
                    <span>Fromagerie ADV</span>
                    <span className="a-mono shrink-0 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      text-{t}
                    </span>
                  </p>
                ))}
              </div>
              <div className="rounded-[var(--a-radius-md)] bg-a-surface-3 p-4">
                <p className="a-mono a-tabular text-[length:var(--a-text-xl)] font-medium">
                  1 234,560 TND
                </p>
                <p className="a-mono a-tabular mt-1 text-[length:var(--a-text-lg)] text-a-fg-muted">
                  12 450,000 kg
                </p>
                <p className="a-mono mt-3 text-[length:var(--a-text-sm)] text-a-fg-subtle">
                  LOT-2026-0042 · SKU-BRIE-250
                </p>
                <p className="a-mono mt-3 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  Geist 100–900 · Geist Mono 100–900 · woff2 auto-hébergés
                </p>
              </div>
            </section>
          </div>

          {/* Iconography */}
          <section className="a-card space-y-4 p-[var(--a-space-5)]">
            <div>
              <h2 className="text-[length:var(--a-text-lg)] font-medium">
                Iconographie — Lucide
              </h2>
              <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                Une famille, un trait : 1,75 px (--a-icon-stroke) · échelle
                bornée 12 / 14 / 16 / 18 / 20 / 24 px (Lot 5)
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-5">
              {[
                { cls: "size-3", px: 12 },
                { cls: "size-3.5", px: 14 },
                { cls: "size-4", px: 16 },
                { cls: "size-[18px]", px: 18 },
                { cls: "size-5", px: 20 },
                { cls: "size-6", px: 24 },
              ].map((s) => (
                <div key={s.px} className="flex flex-col items-center gap-2">
                  <Bell className={s.cls} aria-hidden />
                  <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    {s.px} px
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[length:var(--a-text-sm)] text-a-fg-muted">
              <span className="inline-flex items-center gap-1.5">
                <Check className="size-3.5" aria-hidden />
                Trait standard 1,75 px
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="size-3 a-icon-bold" aria-hidden />
                Coche de contrôle 2,5 px
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ArrowRight className="size-3.5" aria-hidden />
                Directionnelle — miroir RTL prospectif
              </span>
            </div>
          </section>

          {/* Spacing + radius */}
          <section className="a-card space-y-5 p-[var(--a-space-5)]">
            <div>
              <h2 className="text-[length:var(--a-text-lg)] font-medium">
                Spacing & radius
              </h2>
              <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                Échelle 4 px · rayons 12 / 16 / 22 / 36
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-4">
              {SPACES.map((n) => (
                <div key={n} className="flex flex-col items-center gap-2">
                  <div
                    style={{
                      width: `var(--a-space-${n})`,
                      height: `var(--a-space-${n})`,
                      background: "var(--a-accent)",
                      borderRadius: "var(--a-radius-sm)",
                    }}
                  />
                  <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    {n}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-4">
              {RADII.map((r) => (
                <div
                  key={r}
                  className="flex h-16 w-28 items-center justify-center border border-a-border-strong bg-a-surface-3"
                  style={{ borderRadius: `var(--a-radius-${r})` }}
                >
                  <span className="a-mono text-[length:var(--a-text-xs)]">
                    radius-{r}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
