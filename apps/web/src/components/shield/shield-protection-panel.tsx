"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, ShieldQuestion } from "lucide-react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  APageSection,
  ASkeleton,
} from "@/components/a";
import {
  fetchShieldProtectionPending,
  fetchShieldProtectionPolicy,
  processShieldPendingProtection,
  setShieldProtectionPolicy,
  type ShieldPendingProtection,
  type ShieldProtectionMode,
  type ShieldProtectionPolicy,
} from "@/lib/shield-api";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const MODE_LABELS: Record<ShieldProtectionMode, string> = {
  MANUAL: "Manuel",
  AUTO: "Automatique",
  HYBRID: "Hybride",
};

const MODE_HINTS: Record<ShieldProtectionMode, string> = {
  MANUAL: "Chiffrement à la demande depuis le coffre uniquement.",
  AUTO: "Chaque document importé est chiffré dès sa création (keyring déverrouillé requis).",
  HYBRID:
    "Seuls les documents rattachés à une cible métier (client, réclamation, commande, livraison, RH) sont chiffrés automatiquement.",
};

export function ShieldProtectionPanel() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [policy, setPolicy] = useState<ShieldProtectionPolicy | null>(null);
  const [pending, setPending] = useState<ShieldPendingProtection | null>(null);
  const [draft, setDraft] = useState<ShieldProtectionMode>("MANUAL");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const [policyRes, pendingRes] = await Promise.all([
      fetchShieldProtectionPolicy(),
      fetchShieldProtectionPending(),
    ]);
    if (policyRes.status === 403 || pendingRes.status === 403) {
      setState({
        kind: "forbidden",
        message: policyRes.message ?? pendingRes.message ?? "Accès refusé",
      });
      return;
    }
    if (
      policyRes.status >= 400 ||
      pendingRes.status >= 400 ||
      !policyRes.data ||
      !pendingRes.data
    ) {
      setState({
        kind: "error",
        message:
          policyRes.message ??
          pendingRes.message ??
          "Service SHIELD indisponible",
      });
      return;
    }
    setPolicy(policyRes.data);
    setPending(pendingRes.data);
    setDraft(policyRes.data.mode);
    setState({ kind: "ok" });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onSave = useCallback(async () => {
    setBusy(true);
    setFailure(null);
    setMessage(null);
    const res = await setShieldProtectionPolicy(draft);
    setBusy(false);
    if (res.status >= 400 || !res.data) {
      setFailure(res.message ?? "Enregistrement impossible");
      return;
    }
    setPolicy(res.data);
    setDraft(res.data.mode);
    setMessage(`Mode ${MODE_LABELS[res.data.mode]} appliqué.`);
    const pendingRes = await fetchShieldProtectionPending();
    if (pendingRes.data) setPending(pendingRes.data);
  }, [draft]);

  const onProcess = useCallback(async () => {
    setBusy(true);
    setFailure(null);
    setMessage(null);
    const res = await processShieldPendingProtection();
    setBusy(false);
    if (res.status === 423) {
      setFailure(
        "Keyring verrouillé — déverrouillez-le puis relancez le traitement.",
      );
      return;
    }
    if (res.status >= 400 || !res.data) {
      setFailure(res.message ?? "Traitement impossible");
      return;
    }
    const summary = res.data;
    if (summary.deferred > 0) {
      setFailure(
        `${summary.deferred} document(s) différé(s) : keyring verrouillé. Déverrouillez puis relancez.`,
      );
    } else {
      setMessage(
        `${summary.protected} protégé(s), ${summary.skipped} ignoré(s), ${summary.failed} en échec, ${summary.remaining} restant(s).`,
      );
    }
    const pendingRes = await fetchShieldProtectionPending();
    if (pendingRes.data) setPending(pendingRes.data);
  }, []);

  if (state.kind === "loading") {
    return (
      <APageSection
        title="Protection automatique"
        description="Politique de chiffrement appliquée aux nouveaux documents importés."
      >
        <ASkeleton />
      </APageSection>
    );
  }

  if (state.kind === "forbidden") {
    return (
      <APageSection
        title="Protection automatique"
        description="Politique de chiffrement appliquée aux nouveaux documents importés."
      >
        <AForbiddenState message={state.message} />
      </APageSection>
    );
  }

  if (state.kind === "error") {
    return (
      <APageSection
        title="Protection automatique"
        description="Politique de chiffrement appliquée aux nouveaux documents importés."
      >
        <AErrorState message={state.message} onRetry={() => void load()} />
      </APageSection>
    );
  }

  const pendingCount = pending?.items.length ?? 0;

  return (
    <APageSection
      title="Protection automatique"
      description="Choisissez quels documents importés rejoignent le coffre chiffré. Le chiffrement automatique exige un keyring déverrouillé ; sinon les fichiers restent en attente."
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Mode de protection</span>
          <select
            aria-label="Mode de protection"
            className="rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 px-3 py-2 text-sm"
            value={draft}
            disabled={busy}
            onChange={(event) =>
              setDraft(event.target.value as ShieldProtectionMode)
            }
          >
            {(["MANUAL", "AUTO", "HYBRID"] as ShieldProtectionMode[]).map(
              (mode) => (
                <option key={mode} value={mode}>
                  {MODE_LABELS[mode]}
                </option>
              ),
            )}
          </select>
        </label>
        <AButton
          onClick={() => void onSave()}
          disabled={busy || (policy?.mode === draft && !message)}
        >
          Enregistrer
        </AButton>
        <ABadge tone={policy?.mode === "MANUAL" ? "neutral" : "success"}>
          {policy ? MODE_LABELS[policy.mode] : "—"}
        </ABadge>
        <ABadge tone={pendingCount > 0 ? "warning" : "neutral"}>
          {pendingCount} en attente
        </ABadge>
        <AButton
          variant="outline"
          onClick={() => void onProcess()}
          disabled={busy || pendingCount === 0 || policy?.mode === "MANUAL"}
        >
          Protéger la file d’attente
        </AButton>
      </div>

      <p className="mt-2 text-sm text-a-fg-muted">
        {MODE_HINTS[policy?.mode ?? draft]}
      </p>

      {message ? (
        <p className="mt-2 text-sm text-a-success" role="status">
          {message}
        </p>
      ) : null}
      {failure ? (
        <p className="mt-2 text-sm text-a-warning" role="alert">
          {failure}
        </p>
      ) : null}

      {pendingCount === 0 ? (
        <div className="mt-4">
          <AEmptyState
            title="Aucun document en attente"
            description="Les imports à protéger apparaîtront ici dès que le keyring sera indisponible pendant un import."
            icon={<ShieldCheck className="h-6 w-6" />}
          />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[color:var(--a-border-subtle)] rounded-[var(--a-radius-md)] border border-a-border-subtle">
          {(pending?.items ?? []).slice(0, 10).map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
            >
              <span className="flex items-center gap-2">
                <ShieldQuestion className="h-4 w-4 text-a-fg-muted" />
                <span className="font-medium">{item.number}</span>
                <span>{item.title}</span>
              </span>
              <span className="flex items-center gap-2">
                <ABadge tone="neutral">{item.linkType}</ABadge>
                <ABadge
                  tone={item.visibility === "INTERNAL" ? "neutral" : "info"}
                >
                  {item.visibility}
                </ABadge>
              </span>
            </li>
          ))}
        </ul>
      )}
    </APageSection>
  );
}
