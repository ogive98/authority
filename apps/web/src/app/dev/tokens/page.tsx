import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  Info,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { FontProbe } from "./font-probe";

export const metadata = {
  title: "Tokens — AUTHORITY Constitution",
  description:
    "Board pilote de la Constitution d’interface v1.0 (UI-D-051) : tokens, rôle, statuts, typographie, dimensions, rayons, mouvement.",
};

const GRAPHITE = ["g-0", "g-100", "g-200", "g-300", "g-400", "g-500", "g-600", "g-700", "g-800", "g-900"];
const LIME = [
  "lime-50",
  "lime-100",
  "lime-200",
  "lime-300",
  "lime-400",
  "lime-500",
  "lime-600",
  "lime-700",
  "lime-800",
  "lime-900",
];

const ROLES = [
  { token: "surface-base", usage: "Fond de page" },
  { token: "surface-raised", usage: "Panneau, barre, rail droit" },
  { token: "surface-sunken", usage: "Champ, zone creusée" },
  { token: "border-subtle", usage: "Filet, séparateur" },
  { token: "border-strong", usage: "Contour de contrôle" },
  { token: "border-focus", usage: "Anneau de focus" },
  { token: "text-primary", usage: "Texte principal" },
  { token: "text-secondary", usage: "Texte secondaire" },
  { token: "text-tertiary", usage: "Métadonnée" },
  { token: "text-disabled", usage: "Désactivé" },
  { token: "accent", usage: "Action, actif, focus" },
  { token: "accent-hover", usage: "Action survolée" },
  { token: "accent-pressed", usage: "Action pressée" },
  { token: "accent-subtle", usage: "Fond d’action discrète" },
  { token: "accent-contrast", usage: "Texte sur action" },
  { token: "link", usage: "Lien" },
  { token: "sidebar-bg", usage: "Rail gauche" },
  { token: "sidebar-active", usage: "Entrée active du rail" },
  { token: "sidebar-text", usage: "Texte du rail" },
  { token: "sidebar-text-active", usage: "Texte actif du rail" },
] as const;

const STATUSES: {
  key: "success" | "warning" | "danger" | "info" | "signal";
  label: string;
  icon: LucideIcon;
}[] = [
  { key: "success", label: "Succès", icon: CheckCircle2 },
  { key: "warning", label: "Avertissement", icon: AlertTriangle },
  { key: "danger", label: "Danger", icon: XCircle },
  { key: "info", label: "Information", icon: Info },
  { key: "signal", label: "Signal", icon: Flame },
];

const TYPE_SCALE = [
  { token: "fs-title", size: "21 px", weight: 600, sample: "Titre d’écran" },
  { token: "fs-section", size: "15 px", weight: 600, sample: "Titre de section" },
  { token: "fs-body", size: "13 px", weight: 400, sample: "Texte de corps et cellules de tableau" },
  { token: "fs-label", size: "12,5 px", weight: 600, sample: "Libellé de champ" },
  { token: "fs-meta", size: "12 px", weight: 400, sample: "Métadonnée, horodatage" },
] as const;

const DIMENSIONS = [
  { token: "sidebar-w", px: 238 },
  { token: "sidebar-w-min", px: 62 },
  { token: "topbar-h", px: 54 },
  { token: "pagehead-h", px: 56 },
  { token: "filters-h", px: 44 },
  { token: "thead-h", px: 34 },
  { token: "row-compact", px: 36 },
  { token: "row-comfort", px: 44 },
  { token: "btn-h", px: 34 },
  { token: "btn-h-sm", px: 29 },
  { token: "btn-h-lg", px: 40 },
  { token: "icon-btn", px: 32 },
  { token: "pad", px: 20 },
  { token: "gap", px: 12 },
] as const;

const RADII = [
  { token: "r-badge", label: "Badge" },
  { token: "r-input", label: "Champ" },
  { token: "r-button", label: "Bouton" },
  { token: "r-panel", label: "Panneau" },
  { token: "r-modal", label: "Fenêtre" },
] as const;

const ROWS = [
  { lot: "LOT-2026-0042", article: "Brie 250 g", qty: "1 240,500 kg", dlc: "12/01/2027", statut: "success", label: "En stock" },
  { lot: "LOT-2026-0043", article: "Comté 12 mois", qty: "860,000 kg", dlc: "03/02/2027", statut: "warning", label: "À contrôler" },
  { lot: "LOT-2026-0044", article: "Camembert 250 g", qty: "120,250 kg", dlc: "28/12/2026", statut: "danger", label: "Bloqué" },
] as const;

const panel: CSSProperties = {
  background: "var(--surface-raised)",
  border: "1px solid var(--border-subtle)",
  borderRadius: "var(--r-panel)",
  padding: 20,
};

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section style={panel}>
      <h2 style={{ fontSize: "var(--fs-section)", fontWeight: 600, marginBottom: 4 }}>{title}</h2>
      {note ? (
        <p style={{ fontSize: "var(--fs-meta)", color: "var(--text-secondary)", marginBottom: 12 }}>{note}</p>
      ) : null}
      <div style={{ marginTop: note ? 0 : 12 }}>{children}</div>
    </section>
  );
}

function Swatch({ token, label, onDark = false }: { token: string; label: string; onDark?: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <div
        style={{
          height: 40,
          borderRadius: "var(--r-input)",
          border: "1px solid var(--border-subtle)",
          background: `var(--${token})`,
        }}
      />
      <span style={{ fontSize: "var(--fs-meta)", fontWeight: 600 }}>{label}</span>
      <span
        style={{
          fontSize: 11,
          color: onDark ? "var(--g-300)" : "var(--text-tertiary)",
          fontFamily: "var(--font-mono)",
        }}
      >
        --{token}
      </span>
    </div>
  );
}

function StatusChip({ tone, label, icon: Icon }: { tone: string; label: string; icon: LucideIcon }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        height: 24,
        paddingInline: 8,
        borderRadius: "var(--r-badge)",
        border: `1px solid var(--${tone}-border)`,
        background: `var(--${tone}-bg)`,
        color: `var(--${tone}-fg)`,
        fontSize: "var(--fs-meta)",
        fontWeight: 600,
      }}
    >
      <Icon size={14} strokeWidth={1.75} aria-hidden />
      {label}
    </span>
  );
}

export default function DevTokensPage() {
  return (
    <div
      data-constitution=""
      className="a-c-board min-h-screen text-[var(--text-primary)]"
      style={{ padding: "24px 24px 48px" }}
    >
      <div style={{ maxWidth: 1120, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        <header style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 12 }}>
          <div style={{ minWidth: 0, flex: "1 1 420px" }}>
            <p
              className="a-mono"
              style={{ fontSize: "var(--fs-meta)", color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.08em" }}
            >
              Constitution d’interface v1.0 · UI-D-051
            </p>
            <h1 style={{ fontSize: "var(--fs-title)", fontWeight: 600, letterSpacing: "-0.01em", marginTop: 4 }}>
              Tokens &amp; composants — board pilote
            </h1>
            <p style={{ fontSize: "var(--fs-body)", color: "var(--text-secondary)", marginTop: 4 }}>
              Source unique : <code className="a-mono">design/tokens.css</code> →{" "}
              <code className="a-mono">apps/web/src/app/constitution.css</code> (généré par{" "}
              <code className="a-mono">scripts/sync-design-tokens.mjs</code>). Clair seul pour la V1.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <FontProbe />
            <Link
              href="/dev"
              style={{ fontSize: "var(--fs-body)", color: "var(--link)", textDecoration: "underline" }}
            >
              Galerie
            </Link>
            <Link
              href="/"
              style={{ fontSize: "var(--fs-body)", color: "var(--link)", textDecoration: "underline" }}
            >
              Shell
            </Link>
          </div>
        </header>

        <Section title="Primitives — graphite" note="Échelle neutre g-0 → g-900 (surfaces, bordures, texte, rail).">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 12 }}>
            {GRAPHITE.map((t) => (
              <Swatch key={t} token={t} label={t.replace("g-", "")} />
            ))}
          </div>
        </Section>

        <Section title="Primitives — lime" note="Réservée à l’action, à l’actif et au focus. Jamais en décoration ni en statut.">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 12 }}>
            {LIME.map((t) => (
              <Swatch key={t} token={t} label={t.replace("lime-", "")} />
            ))}
          </div>
        </Section>

        <Section title="Rôles sémantiques" note="Les composants consomment les rôles, jamais les primitives.">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
            {ROLES.map((r) => (
              <div
                key={r.token}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 10px",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--r-input)",
                }}
              >
                <span
                  style={{
                    width: 28,
                    height: 28,
                    flexShrink: 0,
                    borderRadius: "var(--r-input)",
                    border: "1px solid var(--border-subtle)",
                    background: `var(--${r.token})`,
                  }}
                />
                <span style={{ minWidth: 0 }}>
                  <span className="a-mono" style={{ display: "block", fontSize: 12, fontWeight: 600 }}>
                    --{r.token}
                  </span>
                  <span style={{ display: "block", fontSize: 11, color: "var(--text-secondary)" }}>{r.usage}</span>
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section
          title="Statuts"
          note="Statut = couleur + icône + libellé (jamais la couleur seule). Sarcelle succès, ambre avertissement, rouge danger, bleu information, orange signal."
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {STATUSES.map((s) => (
              <StatusChip key={s.key} tone={s.key} label={s.label} icon={s.icon} />
            ))}
          </div>
        </Section>

        <Section title="Typographie" note="Space Grotesk, auto-hébergée (woff2 variable latin, OFL 1.1).">
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {TYPE_SCALE.map((t) => (
              <div
                key={t.token}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "baseline",
                  gap: 12,
                  paddingBottom: 10,
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                <span
                  style={{
                    width: 190,
                    flexShrink: 0,
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    color: "var(--text-tertiary)",
                  }}
                >
                  --{t.token} · {t.size} · {t.weight}
                </span>
                <span
                  style={{
                    fontSize: `var(--${t.token})`,
                    fontWeight: t.weight,
                    letterSpacing: t.token === "fs-title" ? "-0.01em" : undefined,
                  }}
                >
                  {t.sample}
                </span>
              </div>
            ))}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "baseline" }}>
              <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-tertiary)" }}>
                Chiffres tabulaires (<code className="a-mono">.a-tabular</code>)
              </span>
              <span className="a-tabular" style={{ fontSize: "var(--fs-body)", whiteSpace: "pre" }}>
                {"1111,10\n8888,80\n1 240,50\n  120,25"}
              </span>
            </div>
          </div>
        </Section>

        <Section title="Dimensions" note="Toutes les cotes d’interface viennent des tokens.">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {DIMENSIONS.map((d) => (
              <div key={d.token} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span
                  style={{
                    width: 190,
                    flexShrink: 0,
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    color: "var(--text-secondary)",
                  }}
                >
                  --{d.token} · {d.px} px
                </span>
                <span
                  style={{
                    height: 10,
                    width: `var(--${d.token})`,
                    maxWidth: "100%",
                    borderRadius: 2,
                    background: "var(--accent)",
                    border: "1px solid var(--accent-pressed)",
                  }}
                />
              </div>
            ))}
          </div>
        </Section>

        <Section title="Rayons" note="Cinq valeurs seulement : 3 / 4 / 5 / 7 / 9 px.">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {RADII.map((r) => (
              <div key={r.token} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <div
                  style={{
                    width: 72,
                    height: 48,
                    borderRadius: `var(--${r.token})`,
                    background: "var(--accent-subtle)",
                    border: "1px solid var(--accent-pressed)",
                  }}
                />
                <span className="a-mono" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                  --{r.token}
                </span>
                <span style={{ fontSize: 11, color: "var(--text-tertiary)" }}>{r.label}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Boutons" note="Lime = action. Un seul bouton primaire par zone. Hauteurs 29 / 34 / 40 px, rayon 5 px.">
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              style={{
                height: "var(--btn-h-lg)",
                paddingInline: 16,
                borderRadius: "var(--r-button)",
                border: "1px solid var(--accent-pressed)",
                background: "var(--accent)",
                color: "var(--accent-contrast)",
                fontSize: "var(--fs-body)",
                fontWeight: 600,
              }}
            >
              Grande action
            </button>
            <button
              type="button"
              style={{
                height: "var(--btn-h)",
                paddingInline: 14,
                borderRadius: "var(--r-button)",
                border: "1px solid var(--accent-pressed)",
                background: "var(--accent)",
                color: "var(--accent-contrast)",
                fontSize: "var(--fs-body)",
                fontWeight: 600,
              }}
            >
              Action primaire
            </button>
            <button
              type="button"
              style={{
                height: "var(--btn-h-sm)",
                paddingInline: 10,
                borderRadius: "var(--r-button)",
                border: "1px solid var(--accent-pressed)",
                background: "var(--accent)",
                color: "var(--accent-contrast)",
                fontSize: "var(--fs-meta)",
                fontWeight: 600,
              }}
            >
              Petite
            </button>
            <button
              type="button"
              style={{
                height: "var(--btn-h)",
                paddingInline: 14,
                borderRadius: "var(--r-button)",
                border: "1px solid var(--border-strong)",
                background: "var(--surface-raised)",
                color: "var(--text-primary)",
                fontSize: "var(--fs-body)",
                fontWeight: 600,
              }}
            >
              Secondaire
            </button>
            <button
              type="button"
              style={{
                height: "var(--btn-h)",
                paddingInline: 10,
                borderRadius: "var(--r-button)",
                border: "1px solid transparent",
                background: "transparent",
                color: "var(--text-secondary)",
                fontSize: "var(--fs-body)",
                fontWeight: 500,
              }}
            >
              Discret
            </button>
            <button
              type="button"
              disabled
              style={{
                height: "var(--btn-h)",
                paddingInline: 14,
                borderRadius: "var(--r-button)",
                border: "1px solid var(--border-subtle)",
                background: "var(--g-200)",
                color: "var(--text-disabled)",
                fontSize: "var(--fs-body)",
                fontWeight: 600,
                cursor: "not-allowed",
              }}
            >
              Désactivé
            </button>
            <button
              type="button"
              style={{
                height: "var(--btn-h)",
                paddingInline: 14,
                borderRadius: "var(--r-button)",
                border: "1px solid var(--accent-pressed)",
                background: "var(--accent)",
                color: "var(--accent-contrast)",
                fontSize: "var(--fs-body)",
                fontWeight: 600,
                outline: "2px solid var(--border-focus)",
                outlineOffset: 2,
              }}
            >
              Focus visible
            </button>
          </div>
        </Section>

        <Section title="Champs" note="Rayon 4 px, fond creusé, focus = contour lime 2 px. L’erreur ajoute bord, icône et message.">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ fontSize: "var(--fs-label)", fontWeight: 600 }}>Code article</span>
              <input
                defaultValue="BR-250"
                style={{
                  height: "var(--btn-h)",
                  paddingInline: 10,
                  borderRadius: "var(--r-input)",
                  border: "1px solid var(--border-strong)",
                  background: "var(--surface-sunken)",
                  color: "var(--text-primary)",
                  fontSize: "var(--fs-body)",
                  boxShadow: "var(--shadow-inset)",
                }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ fontSize: "var(--fs-label)", fontWeight: 600 }}>Quantité (focus)</span>
              <input
                defaultValue="1240,5"
                style={{
                  height: "var(--btn-h)",
                  paddingInline: 10,
                  borderRadius: "var(--r-input)",
                  border: "1px solid var(--accent-pressed)",
                  background: "var(--surface-sunken)",
                  color: "var(--text-primary)",
                  fontSize: "var(--fs-body)",
                  fontVariantNumeric: "tabular-nums",
                  outline: "2px solid var(--border-focus)",
                  outlineOffset: 1,
                }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ fontSize: "var(--fs-label)", fontWeight: 600 }}>DLC</span>
              <input
                defaultValue="31/02/2027"
                aria-invalid="true"
                style={{
                  height: "var(--btn-h)",
                  paddingInline: 10,
                  borderRadius: "var(--r-input)",
                  border: "1px solid var(--danger-border)",
                  background: "var(--surface-sunken)",
                  color: "var(--text-primary)",
                  fontSize: "var(--fs-body)",
                }}
              />
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: "var(--fs-meta)",
                  color: "var(--danger-fg)",
                }}
              >
                <AlertTriangle size={13} strokeWidth={1.75} aria-hidden />
                Date invalide.
              </span>
            </label>
          </div>
        </Section>

        <Section title="Tableau" note="En-tête 34 px, lignes 36 px (compact) ou 44 px (confort), chiffres tabulaires alignés à droite.">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {(["36px", "44px"] as const).map((rowH) => (
              <div key={rowH} style={{ overflowX: "auto", border: "1px solid var(--border-subtle)", borderRadius: "var(--r-panel)" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--fs-body)" }}>
                  <thead>
                    <tr style={{ height: "var(--thead-h)", background: "var(--g-100)", textAlign: "left" }}>
                      <th style={{ paddingInline: 10, fontSize: "var(--fs-label)", fontWeight: 600, color: "var(--text-secondary)" }}>Lot</th>
                      <th style={{ paddingInline: 10, fontSize: "var(--fs-label)", fontWeight: 600, color: "var(--text-secondary)" }}>Article</th>
                      <th style={{ paddingInline: 10, fontSize: "var(--fs-label)", fontWeight: 600, color: "var(--text-secondary)", textAlign: "right" }}>Quantité</th>
                      <th style={{ paddingInline: 10, fontSize: "var(--fs-label)", fontWeight: 600, color: "var(--text-secondary)" }}>DLC</th>
                      <th style={{ paddingInline: 10, fontSize: "var(--fs-label)", fontWeight: 600, color: "var(--text-secondary)" }}>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ROWS.map((r) => {
                      const st = STATUSES.find((s) => s.key === r.statut)!;
                      return (
                        <tr key={r.lot} style={{ height: rowH, borderTop: "1px solid var(--border-subtle)" }}>
                          <td className="a-mono" style={{ paddingInline: 10, fontSize: "var(--fs-meta)" }}>{r.lot}</td>
                          <td style={{ paddingInline: 10 }}>{r.article}</td>
                          <td className="a-tabular" style={{ paddingInline: 10, textAlign: "right" }}>{r.qty}</td>
                          <td className="a-tabular" style={{ paddingInline: 10 }}>{r.dlc}</td>
                          <td style={{ paddingInline: 10 }}>
                            <StatusChip tone={r.statut} label={r.label} icon={st.icon} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p style={{ padding: "4px 10px", fontSize: 11, color: "var(--text-tertiary)", borderTop: "1px solid var(--border-subtle)" }}>
                  Lignes {rowH === "36px" ? "compactes — 36 px" : "confort — 44 px"}
                </p>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Mouvement" note="--motion : 140 ms ease-out ; 0 ms si prefers-reduced-motion. Une seule transition par interaction.">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
            <div
              style={{
                width: 160,
                height: 40,
                borderRadius: "var(--r-button)",
                border: "1px solid var(--border-subtle)",
                background: "var(--surface-sunken)",
                padding: 4,
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: "50%",
                  borderRadius: "var(--r-badge)",
                  background: "var(--accent)",
                  transition: "width var(--motion)",
                }}
                className="a-c-motion-demo"
              />
            </div>
            <code className="a-mono" style={{ fontSize: "var(--fs-meta)", color: "var(--text-secondary)" }}>
              --motion: 140ms ease-out
            </code>
          </div>
        </Section>

        <Section title="Coque (aperçu statique)" note="Barre 54 px, rail gauche 238 px (62 px replié), rail droit à onglets Actions / Widgets, dot-grid statique.">
          <div
            style={{
              display: "flex",
              height: 240,
              overflow: "hidden",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--r-panel)",
            }}
          >
            <div
              style={{
                width: "var(--sidebar-w)",
                maxWidth: "38%",
                flexShrink: 0,
                background: "var(--sidebar-bg)",
                color: "var(--sidebar-text)",
                padding: 8,
                display: "flex",
                flexDirection: "column",
                gap: 4,
                fontSize: "var(--fs-body)",
              }}
            >
              <span style={{ padding: "6px 8px", borderRadius: "var(--r-button)", background: "var(--sidebar-active)", color: "var(--sidebar-text-active)", fontWeight: 600, borderLeft: "3px solid var(--accent)" }}>
                Accueil
              </span>
              <span style={{ padding: "6px 8px" }}>Stock</span>
              <span style={{ padding: "6px 8px" }}>Production</span>
              <span style={{ padding: "6px 8px" }}>Ventes</span>
            </div>
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
              <div
                style={{
                  height: "var(--topbar-h)",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  paddingInline: 12,
                  background: "var(--surface-raised)",
                  borderBottom: "1px solid var(--border-subtle)",
                  fontSize: "var(--fs-body)",
                  fontWeight: 600,
                }}
              >
                AUTHORITY
              </div>
              <div style={{ flex: 1, padding: 14, background: "var(--surface-base)", backgroundImage: "radial-gradient(circle, var(--g-300) 1px, transparent 1.2px)", backgroundSize: "16px 16px" }}>
                <div style={{ ...panel, padding: 12 }}>
                  <span style={{ fontSize: "var(--fs-section)", fontWeight: 600 }}>Panneau</span>
                  <p style={{ fontSize: "var(--fs-meta)", color: "var(--text-secondary)", marginTop: 2 }}>Surface élevée, rayon 7 px, filet 1 px.</p>
                </div>
              </div>
            </div>
            <div
              style={{
                width: 200,
                maxWidth: "30%",
                flexShrink: 0,
                background: "var(--surface-raised)",
                borderLeft: "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div style={{ display: "flex", borderBottom: "1px solid var(--border-subtle)" }}>
                <span style={{ flex: 1, textAlign: "center", padding: "8px 0", fontSize: "var(--fs-label)", fontWeight: 600, borderBottom: "2px solid var(--accent)" }}>Actions</span>
                <span style={{ flex: 1, textAlign: "center", padding: "8px 0", fontSize: "var(--fs-label)", fontWeight: 600, color: "var(--text-secondary)" }}>Widgets</span>
              </div>
              <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 6, fontSize: "var(--fs-meta)", color: "var(--text-secondary)" }}>
                <span>Créer un lot</span>
                <span>Nouvel ordre</span>
                <span>Mouvement stock</span>
              </div>
            </div>
          </div>
        </Section>
      </div>
    </div>
  );
}
