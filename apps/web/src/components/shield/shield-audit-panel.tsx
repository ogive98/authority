"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Fingerprint,
  RefreshCw,
  ShieldCheck,
  Stamp,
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
  createShieldAuditCheckpoint,
  fetchShieldAuditCheckpoints,
  fetchShieldAuditVerify,
  type ShieldAuditCheckpoint,
  type ShieldAuditChainStatus,
  type ShieldAuditVerifyReport,
} from "@/lib/shield-api";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDate, formatIntlDateTime } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | {
      kind: "ok";
      report: ShieldAuditVerifyReport;
      checkpoints: ShieldAuditCheckpoint[];
      status: ShieldAuditChainStatus;
    }
  | { kind: "error"; message: string }
  | { kind: "forbidden"; message: string };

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

function shortHash(hash: string | null): string {
  if (!hash) return "—";
  return `${hash.slice(0, 12)}…${hash.slice(-8)}`;
}

const ISSUE_LABEL: Record<string, string> = {
  sequence_gap: "Séquence manquante",
  link_mismatch: "Lien rompu",
  hash_mismatch: "Empreinte altérée",
  checkpoint_mismatch: "Checkpoint divergent",
  checkpoint_signature: "Signature invalide",
};

export function ShieldAuditPanel() {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [verifyRes, checkpointRes] = await Promise.all([
      fetchShieldAuditVerify(),
      fetchShieldAuditCheckpoints(),
    ]);
    if (!verifyRes.data) {
      setState(
        verifyRes.status === 403
          ? { kind: "forbidden", message: verifyRes.message ?? "Accès refusé" }
          : { kind: "error", message: verifyRes.message ?? "API indisponible" },
      );
      return;
    }
    if (!checkpointRes.data) {
      setState({
        kind: "error",
        message: checkpointRes.message ?? "Checkpoints indisponibles",
      });
      return;
    }
    setState({
      kind: "ok",
      report: verifyRes.data,
      checkpoints: checkpointRes.data.checkpoints,
      status: checkpointRes.data.status,
    });
  }, []);

  useEffect(() => {
    setState({ kind: "loading" });
    void load();
  }, [load]);

  async function onCreateCheckpoint() {
    setBusy(true);
    setMessage(null);
    setError(null);
    const res = await createShieldAuditCheckpoint();
    setBusy(false);
    if (!res.data) {
      if (res.code === "SHIELD.KEYRING_LOCKED") {
        setError(
          "Keyring verrouillé — déverrouillez les clés avant de signer un checkpoint.",
        );
        return;
      }
      if (res.code === "SHIELD.AUDIT_CHAIN_EMPTY") {
        setError("La chaîne est vide : aucun événement d’entreprise à sceller.");
        return;
      }
      setError(res.message ?? "Checkpoint impossible.");
      return;
    }
    setMessage(
      `Checkpoint signé au sommet ${res.data.seq} (${shortHash(res.data.hash)}).`,
    );
    await load();
  }

  if (state.kind === "loading") {
    return <ASkeleton lines={8} />;
  }

  if (state.kind === "forbidden") {
    return (
      <AForbiddenState
        title="Accès refusé"
        message={state.message}
      />
    );
  }

  if (state.kind === "error") {
    return (
      <AErrorState
        title="Intégrité indisponible"
        message={state.message}
        retryable
        onRetry={() => void load()}
      />
    );
  }

  const { report, checkpoints, status } = state;
  const issueCount = report.issues.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
        <Fingerprint className="h-4 w-4 text-a-accent" aria-hidden />
        <span>Chaîne d’audit</span>
        <ABadge tone={report.ok ? "success" : "danger"}>
          {report.ok ? "Intègre" : `${issueCount} anomalie(s)`}
        </ABadge>
        <ABadge tone={status.enabled ? "success" : "neutral"}>
          {status.enabled ? "Active" : "Vide"}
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
          Re-vérifier
        </AButton>
        <AButton
          type="button"
          size="sm"
          disabled={busy || !status.enabled}
          onClick={() => void onCreateCheckpoint()}
        >
          <Stamp className="mr-1 h-4 w-4" aria-hidden />
          {busy ? "Signature…" : "Signer un checkpoint"}
        </AButton>
      </div>

      {message ? (
        <p className="text-[length:var(--a-text-sm)] text-a-success">{message}</p>
      ) : null}
      {error ? (
        <p className="text-[length:var(--a-text-sm)] text-a-danger">{error}</p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard
          label="Événements chaînés"
          value={String(report.events)}
          delta={`${report.legacyEvents} hors chaîne`}
        />
        <AKpiCard
          label="Séquence"
          value={
            report.firstSeq && report.lastSeq
              ? `${report.firstSeq} → ${report.lastSeq}`
              : "—"
          }
        />
        <AKpiCard
          label="Checkpoints signés"
          value={String(
            checkpoints.filter((c) => c.signed && c.ok).length,
          )}
          delta={`${checkpoints.length} au total`}
          deltaTone={status.checkpoints > 0 ? "success" : "warning"}
        />
        <AKpiCard
          label="Dernière vérification"
          value={whenDay(report.verifiedAt, locale)}
          delta={report.ok ? "OK" : "À examiner"}
          deltaTone={report.ok ? "success" : "danger"}
        />
      </div>

      <APageSection
        title="Anomalies détectées"
        description="Toute altération d’un événement, d’un lien ou d’un checkpoint est listée ici avec sa séquence."
      >
        {issueCount === 0 ? (
          <div className="flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-success">
            <ShieldCheck className="h-4 w-4" aria-hidden />
            Aucune anomalie — la chaîne est continue et les checkpoints
            vérifient.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[length:var(--a-text-sm)]">
              <thead className="text-[length:var(--a-text-xs)] uppercase text-a-fg-subtle">
                <tr>
                  <th className="py-2 pr-4">Séquence</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2">Détail</th>
                </tr>
              </thead>
              <tbody>
                {report.issues.map((issue, index) => (
                  <tr
                    key={`${issue.seq}-${issue.kind}-${index}`}
                    className="border-t border-a-border/60"
                  >
                    <td className="a-mono py-2 pr-4 text-a-fg-muted">
                      {issue.seq}
                    </td>
                    <td className="py-2 pr-4">
                      <span className="inline-flex items-center gap-1 text-a-danger">
                        <AlertTriangle className="h-4 w-4" aria-hidden />
                        {ISSUE_LABEL[issue.kind] ?? issue.kind}
                      </span>
                    </td>
                    <td className="py-2 text-a-fg-muted">{issue.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </APageSection>

      <APageSection
        title="Checkpoints"
        description="Chaque checkpoint scelle le sommet de la chaîne et sa signature Ed25519 avec la clé ACTIVE du keyring."
        action={
          <AButton
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !status.enabled}
            onClick={() => void onCreateCheckpoint()}
          >
            <Stamp className="mr-1 h-4 w-4" aria-hidden />
            Signer
          </AButton>
        }
      >
        {checkpoints.length === 0 ? (
          <AEmptyState
            title="Aucun checkpoint"
            description="Déverrouillez le keyring puis signez un checkpoint pour sceller l’état courant du journal."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[length:var(--a-text-sm)]">
              <thead className="text-[length:var(--a-text-xs)] uppercase text-a-fg-subtle">
                <tr>
                  <th className="py-2 pr-4">Sommet</th>
                  <th className="py-2 pr-4">Empreinte</th>
                  <th className="py-2 pr-4">Signature</th>
                  <th className="py-2 pr-4">État</th>
                  <th className="py-2">Créé</th>
                </tr>
              </thead>
              <tbody>
                {checkpoints.map((checkpoint) => (
                  <tr
                    key={checkpoint.id}
                    className="border-t border-a-border/60"
                  >
                    <td className="a-mono py-2 pr-4 text-a-fg-muted">
                      {checkpoint.seq}
                    </td>
                    <td className="a-mono py-2 pr-4 text-a-fg-muted">
                      {shortHash(checkpoint.hash)}
                    </td>
                    <td className="py-2 pr-4">
                      <ABadge
                        tone={checkpoint.signed ? "success" : "neutral"}
                      >
                        {checkpoint.signed ? "Ed25519" : "Non signé"}
                      </ABadge>
                    </td>
                    <td className="py-2 pr-4">
                      <ABadge tone={checkpoint.ok ? "success" : "danger"}>
                        {checkpoint.ok ? "Vérifié" : "Divergent"}
                      </ABadge>
                    </td>
                    <td className="py-2 text-a-fg-muted">
                      {when(checkpoint.createdAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </APageSection>

      <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
        Empreinte de tête : <span className="a-mono">{shortHash(report.headHash)}</span>
        {" · "}
        Fichiers du coffre vérifiés : {report.files.verified}/{report.files.total}
        {report.files.failed > 0 ? ` · ${report.files.failed} en échec` : ""}
        {" · "}
        Dernier checkpoint : {when(status.lastCheckpointAt, locale)}
      </p>
    </div>
  );
}
