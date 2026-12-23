"use client";

import { useEffect, useRef, useState } from "react";
import { AButton, ADialog, AInput } from "@/components/a";
import { fetchInvoice, weighInvoice, type FinInvoice } from "@/lib/finance";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoiceId: string | null;
  onSaved: (invoice: FinInvoice) => void;
};

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ok"; invoice: FinInvoice };

function weightValue(raw: string): number | null {
  const value = raw.trim().replace(",", ".");
  // Refuser les exposants et les décimales supplémentaires, sans arrondir.
  if (!/^\d+(?:\.\d{1,3})?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 && number <= 999999999999.999
    ? number
    : null;
}

function lineLabel(line: FinInvoice["lines"][number]): string {
  return `Ligne ${line.lineNo} — ${line.description} · Unité : ${line.uom ?? "non renseignée"} · Lot : ${line.lot ?? "non renseigné"}`;
}

/** Une session neuve à chaque ouverture / changement de facture. */
export function InvoiceWeighDialog(props: Props) {
  return props.open ? (
    <InvoiceWeighSession key={props.invoiceId ?? "missing"} {...props} />
  ) : null;
}

function InvoiceWeighSession({ open, onOpenChange, invoiceId, onSaved }: Props) {
  const locale = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadRequired, setReloadRequired] = useState(false);
  const savingRef = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!invoiceId) {
      setState({ kind: "error", message: "Identifiant de facture manquant." });
      return;
    }
    setState({ kind: "loading" });
    void fetchInvoice(invoiceId).then((res) => {
      if (!active) return;
      if (!res.ok) {
        setState({
          kind: "error",
          message: res.status === 403
            ? "Accès à cette facture refusé (403)."
            : res.status === 404
              ? "Facture introuvable (404)."
              : res.message,
        });
        return;
      }
      setState({ kind: "ok", invoice: res.data });
      setDrafts(Object.fromEntries(
        res.data.lines.filter((line) => line.weighAtInvoicing)
          .map((line) => [line.id, line.weighedQty ?? ""]),
      ));
      setError(null);
      setReloadRequired(false);
    });
    return () => { active = false; };
  }, [invoiceId, revision]);

  const invoice = state.kind === "ok" ? state.invoice : null;
  const lines = invoice?.lines.filter((line) => line.weighAtInvoicing) ?? [];
  const canSave = invoice !== null && invoice.status !== "CANCELLED" &&
    lines.length > 0 && !reloadRequired;

  function changeOpen(next: boolean) {
    if (savingRef.current) return;
    onOpenChange(next);
  }

  async function save() {
    if (savingRef.current || !canSave || !invoice) return;
    const payload: { id: string; weighedQty: number }[] = [];
    const ids = new Set<string>();
    for (const line of lines) {
      if (ids.has(line.id)) {
        setError("Identifiants de lignes dupliqués : rechargez la facture avant de réessayer.");
        setReloadRequired(true);
        return;
      }
      ids.add(line.id);
      const weighedQty = weightValue(drafts[line.id] ?? "");
      if (weighedQty === null) {
        setError(`${lineLabel(line)} : poids explicite obligatoire, strictement supérieur à 0 et inférieur ou égal à 999999999999,999, avec au plus 3 décimales (virgule ou point).`);
        return;
      }
      payload.push({ id: line.id, weighedQty });
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    const res = await weighInvoice(invoice.id, {
      version: invoice.version,
      lines: payload,
    });
    if (!mounted.current) return;
    savingRef.current = false;
    setSaving(false);
    if (!res.ok) {
      setReloadRequired(res.status === 409 || res.status === 403 || res.status === 404);
      setError(res.status === 409
        ? `Conflit de version (409) : la facture a changé. Votre saisie est conservée. Rechargez explicitement la facture avant tout nouvel enregistrement. ${res.message}`
        : res.status === 403
          ? "Pesée refusée : permission finance.ar.write requise (403). Votre saisie est conservée."
          : res.status === 404
            ? "Facture introuvable (404). Votre saisie est conservée."
            : res.message);
      return;
    }
    // Le parent met à jour son contexte et contrôle la fermeture.
    onSaved(res.data);
  }

  return (
    <ADialog
      open={open}
      onOpenChange={changeOpen}
      title={invoice ? `Pesée — ${invoice.number}` : "Pesée de facture"}
      description="Saisie tracée des poids réels, sans modification des quantités ni des montants, même pour une facture émise."
      size="lg"
      footer={
        <>
          <AButton type="button" size="sm" variant="ghost" disabled={saving} onClick={() => changeOpen(false)}>
            Fermer
          </AButton>
          {canSave ? (
            <AButton type="button" size="sm" disabled={saving} onClick={() => void save()}>
              {saving ? "Enregistrement…" : "Enregistrer les poids"}
            </AButton>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Tous les poids requis doivent être explicitement enregistrés avant de comptabiliser ou d’envoyer la facture.
          Aucun poids n’est déduit des quantités facturées. Toute correction financière se fait hors de cette fenêtre :
          modifier le brouillon, ou établir un avoir pour une facture émise.
        </p>
        {state.kind === "loading" ? <p role="status">Chargement de la facture…</p> : null}
        {state.kind === "error" ? (
          <div role="alert" className="space-y-2 text-[length:var(--a-text-sm)] text-a-danger">
            <p>{state.message}</p>
            {invoiceId ? (
              <AButton type="button" size="sm" variant="secondary" onClick={() => setRevision((v) => v + 1)}>
                Réessayer le chargement
              </AButton>
            ) : null}
          </div>
        ) : null}
        {invoice?.status === "CANCELLED" ? (
          <p role="alert" className="text-a-danger">Facture annulée : la saisie des poids est interdite.</p>
        ) : invoice && lines.length === 0 ? (
          <p role="status">Aucune ligne de cette facture ne nécessite de pesée.</p>
        ) : null}
        {invoice && lines.length > 0 ? (
          <div className="space-y-3">
            <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">Version {invoice.version}</p>
            {lines.map((line) => (
              <div key={line.id} className="space-y-2 rounded-[var(--a-radius-sm)] bg-a-surface-3/60 p-3">
                <label htmlFor={`invoice-weight-${line.id}`} className="block text-[length:var(--a-text-sm)] font-medium">
                  {lineLabel(line)} — Poids réel (obligatoire)
                </label>
                <AInput
                  id={`invoice-weight-${line.id}`}
                  type="text"
                  inputMode="decimal"
                  value={drafts[line.id] ?? ""}
                  disabled={saving || reloadRequired || invoice.status === "CANCELLED"}
                  onChange={(event) => setDrafts((prev) => ({ ...prev, [line.id]: event.target.value }))}
                />
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  Poids enregistré : {line.weighedQty ?? "Non renseigné"} · Date :{" "}
                  {line.weighedAt ? formatIntlDateTime(line.weighedAt, locale) : "Non renseignée"} · Auteur :{" "}
                  {line.weighedByUserId ?? "Non renseigné"}
                </p>
              </div>
            ))}
          </div>
        ) : null}
        {error ? <p role="alert" className="text-[length:var(--a-text-sm)] text-a-danger">{error}</p> : null}
        {reloadRequired ? (
          <AButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={saving || state.kind === "loading"}
            onClick={() => setRevision((v) => v + 1)}
          >
            Abandonner la saisie et recharger la facture
          </AButton>
        ) : null}
      </div>
    </ADialog>
  );
}
