"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import {
  ABadge,
  AButton,
  AErrorState,
  AForbiddenState,
  APageSection,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import {
  fetchShieldHealth,
  requestShieldScan,
  type ShieldHealthCheck,
  type ShieldHealthReport,
} from "@/lib/shield-api";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: ShieldHealthReport }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const STATUS_TONE: Record<
  ShieldHealthReport["status"],
  "success" | "warning" | "danger"
> = {
  ok: "success",
  degraded: "warning",
  critical: "danger",
};

const STATUS_LABEL: Record<ShieldHealthReport["status"], string> = {
  ok: "Opérationnel",
  degraded: "Dégradé",
  critical: "Critique",
};

const CHECK_TONE: Record<
  ShieldHealthCheck["status"],
  "success" | "warning" | "danger"
> = {
  ok: "success",
  warning: "warning",
  critical: "danger",
};

function pct(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

function when(iso: string, locale: string): string {
  return formatIntlDateTime(iso, locale, {
    dateStyle: "short",
    timeStyle: "medium",
  });
}

export function ShieldHealth() {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchShieldHealth();
    if (!res.data) {
      setState(
        res.status === 403
          ? { kind: "forbidden", message: res.message ?? "Accès refusé" }
          : { kind: "error", message: res.message ?? "API indisponible" },
      );
      return;
    }
    setState({ kind: "ok", data: res.data });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onScan() {
    setScanning(true);
    setScanMessage(null);
    const res = await requestShieldScan();
    setScanning(false);
    if (!res.data) {
      setScanMessage(
        res.status === 403
          ? "Permission shield.manage requise."
          : (res.message ?? "Scan indisponible (Thunder/Redis)."),
      );
      return;
    }
    setScanMessage(
      res.data.replayed
        ? `Scan déjà en file (${res.data.status}).`
        : `Scan programmé par Thunder Core (${res.data.status}).`,
    );
  }

  if (state.kind === "loading") {
    return <ASkeleton className="h-64" />;
  }

  if (state.kind === "forbidden") {
    return <AForbiddenState message={state.message} />;
  }

  if (state.kind === "error") {
    return (
      <AErrorState
        message={state.message}
        retryable
        onRetry={() => void load()}
      />
    );
  }

  const data = state.data;
  const m = data.monitoring;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
          <ShieldCheck className="h-4 w-4 text-a-accent" aria-hidden />
          <span>Vérifié le {when(data.checkedAt, locale)}</span>
          <ABadge tone={STATUS_TONE[data.status]}>
            {STATUS_LABEL[data.status]}
          </ABadge>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/shield"
            className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
          >
            Retour au tableau SHIELD
          </Link>
          <Link
            href="/shield/vault"
            className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
          >
            Coffre chiffré
          </Link>
          <AButton
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void load()}
          >
            Re-vérifier
          </AButton>
          <AButton
            type="button"
            size="sm"
            onClick={() => void onScan()}
            disabled={scanning}
          >
            {scanning ? "Programmation…" : "Lancer un scan"}
          </AButton>
        </div>
      </div>
      {scanMessage ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
          {scanMessage}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Mode système" value={m?.systemMode ?? "—"} />
        <Metric label="CPU" value={pct(m?.cpuUsageRatio ?? null)} />
        <Metric label="RAM" value={m ? pct(m.ramUsageRatio) : "—"} />
        <Metric label="API p95" value={m?.apiP95Ms ? `${m.apiP95Ms} ms` : "—"} />
        <Metric
          label="PostgreSQL"
          value={m ? (m.dbOk ? "OK" : "KO") : "—"}
        />
        <Metric
          label="Redis"
          value={
            m
              ? m.redisConfigured
                ? m.redisOk
                  ? "OK"
                  : "KO"
                : "non configuré"
              : "—"
          }
        />
        <Metric label="Outbox en retard" value={m ? String(m.outboxLag) : "—"} />
        <Metric label="DLQ / jobs en échec" value={m ? `${m.dlq} / ${m.jobs.failed}` : "—"} />
      </div>

      <APageSection
        title="Contrôles"
        description="Chaque contrôle est calculé à la demande — aucun état simulé."
      >
        <ASoftTable>
          <ASoftThead>
            <ASoftTr>
              <ASoftTh>Contrôle</ASoftTh>
              <ASoftTh>État</ASoftTh>
              <ASoftTh>Message</ASoftTh>
            </ASoftTr>
          </ASoftThead>
          <tbody>
            {data.checks.map((check) => (
              <ASoftTr key={check.id}>
                <ASoftTd>
                  <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg">
                    {check.id}
                  </span>
                  <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {check.label}
                  </p>
                </ASoftTd>
                <ASoftTd>
                  <ABadge tone={CHECK_TONE[check.status]}>
                    {check.status}
                  </ABadge>
                </ASoftTd>
                <ASoftTd>
                  <span className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                    {check.message}
                  </span>
                </ASoftTd>
              </ASoftTr>
            ))}
          </tbody>
        </ASoftTable>
      </APageSection>

      <APageSection title="Intégrité">
        <dl className="grid gap-2 text-[length:var(--a-text-sm)] sm:grid-cols-3">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-a-fg-muted">Journal</dt>
            <dd className="a-mono text-[length:var(--a-text-xs)]">
              {data.integrity.journal}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-a-fg-muted">Chaîne de hachage</dt>
            <dd className="a-mono text-[length:var(--a-text-xs)]">
              {data.integrity.hashChain}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-a-fg-muted">Chiffrement documents</dt>
            <dd className="a-mono text-[length:var(--a-text-xs)]">
              {data.integrity.documentEncryption}
            </dd>
          </div>
        </dl>
      </APageSection>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="a-card px-4 py-3">
      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">{label}</p>
      <p className="a-mono a-tabular mt-1 truncate text-[length:var(--a-text-md)] text-a-fg">
        {value}
      </p>
    </div>
  );
}
