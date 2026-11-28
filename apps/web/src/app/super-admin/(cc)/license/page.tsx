"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AButton,
  AErrorState,
  AInput,
  AKpiCard,
  AScreenHeader,
  ASkeleton,
} from "@/components/a";
import {
  activateSaLicense,
  fetchSaLicense,
  fetchSaLicenseHistory,
  startSaDemo,
  type SaLicenseHistoryEntry,
  type SaLicenseOverview,
} from "@/lib/super-admin-license";

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  expired: "Expirée",
  invalid: "Signature invalide",
  grace: "Grâce",
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("fr-FR", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

export default function SuperAdminLicensePage() {
  const [overview, setOverview] = useState<SaLicenseOverview | null>(null);
  const [history, setHistory] = useState<SaLicenseHistoryEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stepUpCode, setStepUpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [plan, setPlan] = useState("starter");
  const [maxSites, setMaxSites] = useState("1");
  const [maxUsers, setMaxUsers] = useState("10");
  const [issuedAt, setIssuedAt] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [expiresAt, setExpiresAt] = useState(
    new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
  );
  const [signature, setSignature] = useState("");

  const reload = useCallback(async () => {
    setLoadError(null);
    const [licenseRes, historyRes] = await Promise.all([
      fetchSaLicense(),
      fetchSaLicenseHistory(),
    ]);
    if (!licenseRes.ok) {
      setLoadError(licenseRes.message);
      return;
    }
    setOverview(licenseRes.data);
    if (historyRes.ok) setHistory(historyRes.data.items);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function onStartDemo() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    setActionError(null);
    const res = await startSaDemo({ stepUpCode: stepUpCode.trim() || undefined });
    if (!res.ok) setActionError(res.message);
    else {
      setFeedback("Licence démo activée pour 30 jours (1 site, 5 comptes).");
      await reload();
    }
    setBusy(false);
  }

  async function onActivate() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    setActionError(null);
    const res = await activateSaLicense({
      payload: {
        plan: plan.trim().toLowerCase(),
        maxSites: Number(maxSites),
        maxUsers: Number(maxUsers),
        issuedAt: new Date(`${issuedAt}T00:00:00.000Z`).toISOString(),
        expiresAt: new Date(`${expiresAt}T23:59:59.000Z`).toISOString(),
      },
      signature: signature.trim(),
      stepUpCode: stepUpCode.trim() || undefined,
    });
    if (!res.ok) setActionError(res.message);
    else {
      setFeedback("Licence signée activée.");
      setSignature("");
      await reload();
    }
    setBusy(false);
  }

  if (!overview && !loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Licence" />
        <div className="p-[var(--a-space-6)]">
          <ASkeleton className="h-48 w-full" />
        </div>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <AScreenHeader kicker="Control Center" title="Licence" />
        <div className="p-[var(--a-space-6)]">
          <AErrorState message={loadError} />
          <AButton className="mt-4" variant="secondary" onClick={() => void reload()}>
            Réessayer
          </AButton>
        </div>
      </>
    );
  }

  const license = overview!;
  const modulesLabel =
    license.moduleKeys === "*"
      ? "Tous les modules"
      : Array.isArray(license.moduleKeys)
        ? `${license.moduleKeys.length} modules`
        : "—";

  return (
    <>
      <AScreenHeader
        kicker="Control Center"
        title="Licence"
        description="Édition active, limites et modules autorisés. Le contrôle des modules est appliqué par l’API à chaque requête."
        primary={
          <AButton asChild variant="secondary" size="sm">
            <Link href="/super-admin/keys">Clés & ventes</Link>
          </AButton>
        }
      />
      <div className="space-y-[var(--a-space-6)] p-[var(--a-space-6)]">
        <section className="a-card space-y-4 p-[var(--a-space-4)]">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[length:var(--a-text-xs)] uppercase tracking-wide text-a-fg-subtle">
                État de l’instance
              </p>
              <p className="text-[length:var(--a-text-lg)] font-medium text-a-fg">
                {license.configured
                  ? `${license.editionLabel ?? license.plan} · ${STATUS_LABEL[license.status ?? ""] ?? license.status}`
                  : "Aucune licence configurée"}
              </p>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {license.configured
                  ? `Source ${license.source === "DEMO" ? "démo auto-limitée" : "signée"} · expiration ${formatDate(license.expiresAt)}`
                  : "Tous les modules restent disponibles tant qu’aucune licence n’est posée."}
              </p>
            </div>
            <label className="flex min-w-[240px] flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Code TOTP (step-up)
              </span>
              <AInput
                value={stepUpCode}
                onChange={(e) => setStepUpCode(e.target.value)}
                placeholder="123456"
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AKpiCard
              label="Sites"
              value={`${license.usage.sites}${license.limits ? ` / ${license.limits.maxSites}` : ""}`}
            />
            <AKpiCard
              label="Comptes"
              value={`${license.usage.users}${license.limits ? ` / ${license.limits.maxUsers}` : ""}`}
            />
            <AKpiCard label="Modules" value={modulesLabel} />
            <AKpiCard
              label="Expiration"
              value={license.configured ? formatDate(license.expiresAt) : "—"}
            />
          </div>

          {feedback ? (
            <p className="rounded-[var(--a-radius-sm)] bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-success">
              {feedback}
            </p>
          ) : null}
          {actionError ? (
            <p className="rounded-[var(--a-radius-sm)] bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger">
              {actionError}
            </p>
          ) : null}

          {!license.configured ? (
            <div className="flex flex-wrap items-center gap-3 border-t border-a-border-subtle pt-4">
              <div className="min-w-0 flex-1">
                <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                  Démarrer la démo
                </p>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  30 jours, 1 site, 5 comptes. Une seule démo par instance, jamais
                  réactivable après une licence signée.
                </p>
              </div>
              <AButton disabled={busy} onClick={() => void onStartDemo()}>
                Activer la démo
              </AButton>
            </div>
          ) : null}
        </section>

        <section className="a-card space-y-3 p-[var(--a-space-4)]">
          <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Éditions disponibles
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {license.catalogue.map((edition) => {
              const current = license.configured && license.plan === edition.id;
              return (
                <article
                  key={edition.id}
                  className={`rounded-[var(--a-radius-md)] border p-3 ${
                    current
                      ? "border-a-accent bg-a-accent-muted"
                      : "border-a-border-subtle bg-a-surface-2"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                      {edition.label}
                    </p>
                    <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      {edition.paid ? "PAYANT" : "DÉMO"}
                    </span>
                  </div>
                  <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {edition.description}
                  </p>
                  <p className="mt-2 a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    {edition.maxSites} site(s) · {edition.maxUsers} comptes ·{" "}
                    {edition.durationDays} j · {edition.moduleKeys.length} modules
                  </p>
                  {current ? (
                    <p className="mt-2 text-[length:var(--a-text-xs)] text-a-accent">
                      Édition active
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>

        <section className="a-card space-y-4 p-[var(--a-space-4)]">
          <div>
            <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
              Activer une licence signée
            </h2>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Payload et signature HMAC fournis par l’émetteur. Remplacer une
              licence conserve l’historique.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Édition</span>
              <select
                className="h-9 rounded-[var(--a-radius-sm)] border border-a-border-subtle bg-a-surface-2 px-2 text-[length:var(--a-text-sm)] text-a-fg"
                value={plan}
                onChange={(e) => {
                  const value = e.target.value;
                  setPlan(value);
                  const edition = license.catalogue.find((item) => item.id === value);
                  if (edition) {
                    setMaxSites(String(edition.maxSites));
                    setMaxUsers(String(edition.maxUsers));
                    setExpiresAt(
                      new Date(Date.now() + edition.durationDays * 86400000)
                        .toISOString()
                        .slice(0, 10),
                    );
                  }
                }}
              >
                {license.catalogue
                  .filter((edition) => edition.paid)
                  .map((edition) => (
                    <option key={edition.id} value={edition.id}>
                      {edition.label}
                    </option>
                  ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Sites max</span>
              <AInput value={maxSites} onChange={(e) => setMaxSites(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Comptes max</span>
              <AInput value={maxUsers} onChange={(e) => setMaxUsers(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Émise le</span>
              <AInput
                type="date"
                value={issuedAt}
                onChange={(e) => setIssuedAt(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Expire le</span>
              <AInput
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 md:col-span-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">Signature</span>
              <AInput
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                placeholder="HMAC hex"
                className="a-mono"
              />
            </label>
          </div>
          <AButton
            disabled={busy || signature.trim().length < 16}
            variant="primary"
            onClick={() => void onActivate()}
          >
            Activer la licence
          </AButton>
        </section>

        <section className="a-card space-y-3 p-[var(--a-space-4)]">
          <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
            Historique des activations
          </h2>
          {history.length === 0 ? (
            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Aucune activation enregistrée.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[length:var(--a-text-sm)]">
                <thead className="text-[length:var(--a-text-xs)] uppercase text-a-fg-subtle">
                  <tr>
                    <th className="py-2 pr-4">Activée le</th>
                    <th className="py-2 pr-4">Édition</th>
                    <th className="py-2 pr-4">Source</th>
                    <th className="py-2 pr-4">Limites</th>
                    <th className="py-2 pr-4">Expire le</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry) => (
                    <tr key={entry.id} className="border-t border-a-border-subtle">
                      <td className="py-2 pr-4 text-a-fg-muted">
                        {new Date(entry.activatedAt).toLocaleString("fr-FR")}
                      </td>
                      <td className="py-2 pr-4 text-a-fg">{entry.plan}</td>
                      <td className="py-2 pr-4 a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        {entry.source}
                      </td>
                      <td className="py-2 pr-4 text-a-fg-muted">
                        {entry.maxSites} sites · {entry.maxUsers} comptes
                      </td>
                      <td className="py-2 pr-4 text-a-fg-muted">
                        {formatDate(entry.expiresAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
