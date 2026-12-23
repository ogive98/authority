"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  History,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AKpiCard,
  APageSection,
  ASkeleton,
} from "@/components/a";
import {
  fetchShieldRecoveryDrills,
  runShieldRecoveryDrill,
  type ShieldRecoveryDrill,
  type ShieldRecoveryDrillCheck,
  type ShieldRecoverySummary,
} from "@/lib/shield-api";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDate, formatIntlDateTime } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | {
      kind: "ok";
      drills: ShieldRecoveryDrill[];
      summary: ShieldRecoverySummary;
    }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function when(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** Compact date for KPI tiles — fits the tabular width without clipping. */
function whenDay(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  return formatIntlDate(iso, locale, {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function checkTone(
  status: ShieldRecoveryDrillCheck["status"],
): "success" | "warning" | "danger" | "neutral" {
  if (status === "ok") return "success";
  if (status === "warn") return "warning";
  if (status === "fail") return "danger";
  return "neutral";
}

function checkLabel(status: ShieldRecoveryDrillCheck["status"]): string {
  if (status === "ok") return "OK";
  if (status === "warn") return "Vigilance";
  if (status === "fail") return "Échec";
  return "Ignoré";
}

export function ShieldRecoveryPanel() {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchShieldRecoveryDrills();
    if (!res.data) {
      setState(
        res.status === 403
          ? { kind: "forbidden", message: res.message ?? "Accès refusé" }
          : { kind: "error", message: res.message ?? "API indisponible" },
      );
      return;
    }
    setState({
      kind: "ok",
      drills: res.data.drills,
      summary: res.data.summary,
    });
  }, []);

  useEffect(() => {
    setState({ kind: "loading" });
    void load();
  }, [load]);

  async function onRun() {
    setBusy(true);
    setMessage(null);
    setError(null);
    const res = await runShieldRecoveryDrill();
    setBusy(false);
    if (!res.data) {
      if (res.status === 404) {
        setError(
          "Aucune sauvegarde restaurable — vérifiez une sauvegarde avant le drill.",
        );
        return;
      }
      setError(res.message ?? "Drill impossible.");
      return;
    }
    setMessage(
      `Drill ${res.data.status} — ${res.data.durationMs} ms, ${res.data.checks.filter((c) => c.status === "fail").length} échec(s).`,
    );
    await load();
  }

  if (state.kind === "loading") {
    return <ASkeleton lines={8} />;
  }
  if (state.kind === "forbidden") {
    return <AForbiddenState title="Accès refusé" message={state.message} />;
  }
  if (state.kind === "error") {
    return (
      <AErrorState
        title="Tests de récupération indisponibles"
        message={state.message}
        retryable
        onRetry={() => void load()}
      />
    );
  }

  const { drills, summary } = state;
  const latest = drills[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
        <History className="h-4 w-4 text-a-accent" aria-hidden />
        <span>Répétition de restauration</span>
        <ABadge
          tone={
            latest
              ? latest.status === "PASS"
                ? "success"
                : "danger"
              : "neutral"
          }
        >
          {latest ? latest.status : "Aucun drill"}
        </ABadge>
        <ABadge tone={summary.stale ? "warning" : "success"}>
          {summary.stale ? "À rafraîchir" : "À jour"}
        </ABadge>
        <span className="flex-1" />
        <AButton
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void load()}
        >
          <RefreshCw className="mr-1 h-4 w-4" aria-hidden />
          Actualiser
        </AButton>
        <AButton
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => void onRun()}
        >
          <PlayCircle className="mr-1 h-4 w-4" aria-hidden />
          {busy ? "Drill en cours…" : "Lancer un drill"}
        </AButton>
      </div>

      {message ? (
        <p className="text-[length:var(--a-text-sm)] text-a-success">{message}</p>
      ) : null}
      {error ? (
        <p className="text-[length:var(--a-text-sm)] text-a-danger">{error}</p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard label="Drills exécutés" value={String(summary.total)} />
        <AKpiCard
          label="Réussis"
          value={String(summary.passed)}
          deltaTone="success"
          delta={summary.total ? `${Math.round((summary.passed / summary.total) * 100)} %` : undefined}
        />
        <AKpiCard
          label="Échoués"
          value={String(summary.failed)}
          deltaTone={summary.failed > 0 ? "danger" : "neutral"}
        />
        <AKpiCard
          label="Dernier succès"
          value={whenDay(summary.lastPassAt, locale)}
          delta={summary.stale ? "> 90 jours" : "Récent"}
          deltaTone={summary.stale ? "warning" : "success"}
        />
      </div>

      <APageSection
        title="Contrôles du dernier drill"
        description="Lecture seule : présence de l’artefact, empreinte SHA-256, format restaurable, manifeste, état restaurable et joignabilité de la base."
      >
        {!latest ? (
          <AEmptyState
            title="Aucun drill"
            description="Lancez une répétition non destructive sur la dernière sauvegarde vérifiée."
          />
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[length:var(--a-text-xs)] text-a-fg-subtle">
              <ABadge tone={latest.status === "PASS" ? "success" : "danger"}>
                {latest.status}
              </ABadge>
              <span>{when(latest.startedAt, locale)}</span>
              <span>· {latest.durationMs} ms</span>
              {latest.backupLabel ? <span>· {latest.backupLabel}</span> : null}
            </div>
            <ul className="grid gap-2 md:grid-cols-2">
              {latest.checks.map((check) => (
                <li
                  key={check.id}
                  className="rounded-[var(--a-radius-md)] border border-a-border/60 bg-a-surface-2/40 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg">
                      {check.status === "fail" ? (
                        <XCircle className="h-4 w-4 text-a-danger" aria-hidden />
                      ) : check.status === "warn" ? (
                        <ShieldAlert
                          className="h-4 w-4 text-a-warning"
                          aria-hidden
                        />
                      ) : (
                        <CheckCircle2
                          className="h-4 w-4 text-a-success"
                          aria-hidden
                        />
                      )}
                      {check.label}
                    </span>
                    <ABadge tone={checkTone(check.status)}>
                      {checkLabel(check.status)}
                    </ABadge>
                  </div>
                  <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {check.detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </APageSection>

      <APageSection
        title="Historique"
        description="Chaque drill est journalisé (shield.recovery.drill) et conservé pour audit."
        action={
          <AButton
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void onRun()}
          >
            <PlayCircle className="mr-1 h-4 w-4" aria-hidden />
            Nouveau drill
          </AButton>
        }
      >
        {drills.length === 0 ? (
          <AEmptyState title="Historique vide" description="Aucun drill enregistré." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[length:var(--a-text-sm)]">
              <thead className="text-[length:var(--a-text-xs)] uppercase text-a-fg-subtle">
                <tr>
                  <th className="py-2 pr-4">Démarré</th>
                  <th className="py-2 pr-4">Statut</th>
                  <th className="py-2 pr-4">Échecs</th>
                  <th className="py-2 pr-4">Durée</th>
                  <th className="py-2">Sauvegarde</th>
                </tr>
              </thead>
              <tbody>
                {drills.map((drill) => (
                  <tr key={drill.id} className="border-t border-a-border/60">
                    <td className="py-2 pr-4 text-a-fg-muted">
                      {when(drill.startedAt, locale)}
                    </td>
                    <td className="py-2 pr-4">
                      <ABadge
                        tone={drill.status === "PASS" ? "success" : "danger"}
                      >
                        {drill.status}
                      </ABadge>
                    </td>
                    <td className="a-mono py-2 pr-4 text-a-fg-muted">
                      {drill.checks.filter((c) => c.status === "fail").length}
                    </td>
                    <td className="a-mono py-2 pr-4 text-a-fg-muted">
                      {drill.durationMs} ms
                    </td>
                    <td className="a-mono py-2 text-a-fg-subtle">
                      {drill.backupId ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </APageSection>
    </div>
  );
}
