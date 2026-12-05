"use client";

import { useEffect, useState } from "react";
import { AButton } from "@/components/a";
import { PrefsInvoicePrintPanel } from "@/components/settings/prefs-invoice-print-panel";
import { PrefsToggleRow } from "@/components/settings/prefs-toggle-row";
import { fetchEffectiveSettings, putCompanySetting } from "@/lib/settings";
import { softPanel } from "@/lib/d294-ui";

type Props = {
  canCompanyWrite: boolean;
  creditEnforce: boolean;
  onCreditEnforceChange: (value: boolean) => void;
};

/** Compartiment « finance » — impression facture, jalons J+n, seuil crédit, blocage. */
export function SettingsFinanceCompartment({
  canCompanyWrite,
  creditEnforce,
  onCreditEnforceChange,
}: Props) {
  return (
    <section className={`${softPanel} max-w-xl space-y-6`}>
      <PrefsInvoicePrintPanel canCompanyWrite={canCompanyWrite} />
      <div>
        <h2 className="mb-2 text-[length:var(--a-text-md)] font-medium text-a-accent">
          Recouvrement — jalons J+n
        </h2>
        <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Jours après échéance pour signal FIN-INTEL (ex. 1,7,15,30).
          Vide = tout retard. Pas de taux fiscaux. Relances SMTP/WA =
          compartiment Envois.
        </p>
        <CollectionRemindDaysEditor canWrite={canCompanyWrite} />
      </div>
      <div>
        <h2 className="mb-2 text-[length:var(--a-text-md)] font-medium text-a-accent">
          Crédit — seuil pression
        </h2>
        <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
          Ratio encours / plafond pour signal Thunder (défaut 0,80).
          Dépassement = 100 %. Pas un barème fiscal.
        </p>
        <CreditWarnRatioEditor canWrite={canCompanyWrite} />
      </div>
      <div>
        <h2 className="mb-1 text-[length:var(--a-text-md)] font-medium text-a-accent">
          Crédit — blocage commandes
        </h2>
        <PrefsToggleRow
          title="Appliquer la limite de crédit"
          description="Si actif, refuse la confirmation de commande quand encours + commande dépasse le plafond client (finance.credit.enforce)."
          checked={creditEnforce}
          onCheckedChange={onCreditEnforceChange}
        />
      </div>
    </section>
  );
}

function CollectionRemindDaysEditor({ canWrite }: { canWrite: boolean }) {
  const [draft, setDraft] = useState("1,7,15,30");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!canWrite) return;
    void (async () => {
      const res = await fetchEffectiveSettings();
      if (!res.ok) return;
      const row = res.data.settings.find(
        (s) => s.key === "finance.collection.remind_days",
      );
      if (Array.isArray(row?.value)) {
        setDraft(row.value.map(String).join(","));
      }
    })();
  }, [canWrite]);

  async function onSave() {
    if (!canWrite || busy) return;
    const days = draft
      .split(/[,;\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0)
      .map((n) => Math.trunc(n));
    const unique = [...new Set(days)].sort((a, b) => a - b);
    setBusy(true);
    setMsg(null);
    setErr(null);
    const r = await putCompanySetting("finance.collection.remind_days", unique);
    setBusy(false);
    if (!r.ok) {
      setErr(r.message);
      return;
    }
    setDraft(unique.join(","));
    setMsg("Jalons enregistrés.");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="a-mono h-9 w-56 rounded-xl bg-a-surface-3 px-3 text-[length:var(--a-text-sm)] text-a-fg outline-none focus:ring-2 focus:ring-a-accent"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="1,7,15,30"
          aria-label="Jalons jours de retard"
        />
        <AButton
          type="button"
          size="sm"
          variant="primary"
          disabled={busy}
          onClick={() => void onSave()}
        >
          {busy ? "…" : "Enregistrer"}
        </AButton>
      </div>
      {msg ? (
        <p className="text-[length:var(--a-text-xs)] text-a-success">{msg}</p>
      ) : null}
      {err ? (
        <p className="text-[length:var(--a-text-xs)] text-a-danger">{err}</p>
      ) : null}
    </div>
  );
}

function CreditWarnRatioEditor({ canWrite }: { canWrite: boolean }) {
  const [draft, setDraft] = useState("0.80");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!canWrite) return;
    void (async () => {
      const res = await fetchEffectiveSettings();
      if (!res.ok) return;
      const row = res.data.settings.find(
        (s) => s.key === "finance.credit.warn_ratio",
      );
      if (typeof row?.value === "number") {
        setDraft(row.value.toFixed(2));
      }
    })();
  }, [canWrite]);

  async function onSave() {
    if (!canWrite || busy) return;
    const n = Number(draft.replace(",", "."));
    if (!Number.isFinite(n) || n < 0.05 || n > 1) {
      setErr("Ratio entre 0,05 et 1,00.");
      return;
    }
    setBusy(true);
    setMsg(null);
    setErr(null);
    const r = await putCompanySetting("finance.credit.warn_ratio", n);
    setBusy(false);
    if (!r.ok) {
      setErr(r.message);
      return;
    }
    setDraft(n.toFixed(2));
    setMsg("Seuil enregistré.");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="a-mono h-9 w-28 rounded-xl bg-a-surface-3 px-3 text-[length:var(--a-text-sm)] text-a-fg outline-none focus:ring-2 focus:ring-a-accent"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="0.80"
          aria-label="Seuil pression crédit"
        />
        <AButton
          type="button"
          size="sm"
          variant="primary"
          disabled={busy}
          onClick={() => void onSave()}
        >
          {busy ? "…" : "Enregistrer"}
        </AButton>
      </div>
      {msg ? (
        <p className="text-[length:var(--a-text-xs)] text-a-success">{msg}</p>
      ) : null}
      {err ? (
        <p className="text-[length:var(--a-text-xs)] text-a-danger">{err}</p>
      ) : null}
    </div>
  );
}
