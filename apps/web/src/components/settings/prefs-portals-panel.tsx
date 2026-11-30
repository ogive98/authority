"use client";

import { useEffect, useState } from "react";
import { AButton, AErrorState, ASkeleton } from "@/components/a";
import { PrefsToggleRow } from "@/components/settings/prefs-toggle-row";
import {
  CUSTOMER_PORTAL_FEATURES,
  EMPLOYEE_PORTAL_FEATURES,
} from "@/lib/portal-features";
import {
  fetchPortalSettings,
  savePortalSettings,
  type PortalSettings,
} from "@/lib/settings";

type Draft = PortalSettings;

function allEnabled(): Draft {
  const enable = (rows: readonly { key: string }[]) =>
    Object.fromEntries(rows.map((row) => [row.key, true]));
  return {
    customer: enable(CUSTOMER_PORTAL_FEATURES),
    employee: enable(EMPLOYEE_PORTAL_FEATURES),
  };
}

export function PrefsPortalsPanel({ canCompanyWrite }: { canCompanyWrite: boolean }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!canCompanyWrite) return;
    let cancelled = false;
    setDraft(null);
    setLoadError(null);
    setSaveError(null);
    setSaved(false);
    void (async () => {
      const res = await fetchPortalSettings();
      if (cancelled) return;
      if (!res.ok) {
        setLoadError(res.message);
        return;
      }
      setDraft(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [canCompanyWrite, reload]);

  function toggle(realm: "customer" | "employee", key: string, value: boolean) {
    setDraft((current) =>
      current ? { ...current, [realm]: { ...current[realm], [key]: value } } : current,
    );
    setSaved(false);
    setSaveError(null);
  }

  async function save() {
    if (!canCompanyWrite || !draft || busy) return;
    setBusy(true);
    setSaveError(null);
    setSaved(false);
    try {
      const res = await savePortalSettings({
        customer: draft.customer,
        employee: draft.employee,
      });
      if (!res.ok) {
        setSaveError(res.message);
        return;
      }
      setDraft(res.data);
      setSaved(true);
    } catch {
      setSaveError("Enregistrement non confirmé — réessayez.");
    } finally {
      setBusy(false);
    }
  }

  if (!canCompanyWrite) return null;

  const enabledCount = draft
    ? [...Object.values(draft.customer), ...Object.values(draft.employee)].filter(
        Boolean,
      ).length
    : 0;
  const totalCount = CUSTOMER_PORTAL_FEATURES.length + EMPLOYEE_PORTAL_FEATURES.length;

  return (
    <section className="max-w-2xl space-y-5" aria-labelledby="portals-heading">
      <div>
        <h2
          id="portals-heading"
          className="text-[length:var(--a-text-md)] font-medium text-a-accent"
        >
          Portails PWA — client & employé
        </h2>
        <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Choisissez les fonctionnalités visibles dans chaque portail. Une
          section désactivée disparaît de la navigation et son accès direct est
          bloqué pour tous les utilisateurs de la société.
        </p>
      </div>

      {loadError ? (
        <AErrorState
          message={loadError}
          retryable
          onRetry={() => setReload((n) => n + 1)}
        />
      ) : !draft ? (
        <ASkeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                Portail client B2B
              </h3>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                /portal · session client séparée
              </p>
              <div className="mt-2 divide-y divide-a-border">
                {CUSTOMER_PORTAL_FEATURES.map((row) => (
                  <PrefsToggleRow
                    key={row.key}
                    title={row.label}
                    checked={draft.customer[row.key] !== false}
                    onCheckedChange={(value) =>
                      toggle("customer", row.key, value)
                    }
                    disabled={busy}
                  />
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                Portail employé
              </h3>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                /employee-portal · session salarié séparée
              </p>
              <div className="mt-2 divide-y divide-a-border">
                {EMPLOYEE_PORTAL_FEATURES.map((row) => (
                  <PrefsToggleRow
                    key={row.key}
                    title={row.label}
                    checked={draft.employee[row.key] !== false}
                    onCheckedChange={(value) =>
                      toggle("employee", row.key, value)
                    }
                    disabled={busy}
                  />
                ))}
              </div>
            </div>
          </div>

          {saveError ? <AErrorState message={saveError} /> : null}

          <div className="flex flex-wrap items-center gap-2">
            <AButton type="button" size="sm" disabled={busy} onClick={() => void save()}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setDraft(allEnabled());
                setSaved(false);
                setSaveError(null);
              }}
            >
              Tout activer
            </AButton>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              {enabledCount} / {totalCount} sections actives
            </p>
            {saved ? (
              <p role="status" className="text-[length:var(--a-text-xs)] text-a-success">
                Portails enregistrés pour la société.
              </p>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
