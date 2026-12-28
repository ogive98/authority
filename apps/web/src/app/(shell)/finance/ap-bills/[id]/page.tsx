"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  AContextPanel,
  ADetailGrid,
  ADrawer,
  AErrorState,
  AForbiddenState,
  AInput,
  AOverflowMenu,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  ASwitch,
  type AOverflowItem,
  useAConfirm,
} from "@/components/a";
import { DocumentActions } from "@/components/document-actions";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import {
  AP_BILL_STATUS_LABELS,
  apBillBadgeTone,
  cancelApBill,
  createApPayment,
  fetchApBill,
  fetchFinanceExpertiseHints,
  postApBill,
  type FinApBill,
} from "@/lib/finance";
import { ExpertiseHintsStrip } from "@/components/expertise-hints-strip";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: FinApBill }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type PayForm = {
  amount: string;
  method: string;
  paymentDate: string;
  reference: string;
  applyRas: boolean;
};

export default function FinanceApBillFichePage() {
  const locale = useIntlLocale();
  const [confirm, confirmElement] = useAConfirm();
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState<PayForm | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [paySuccess, setPaySuccess] = useState<string | null>(null);
  const [rasHint, setRasHint] = useState<string | null>(null);
  const [rasPreviewAmount, setRasPreviewAmount] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!id) {
      setState({ kind: "error", message: "Identifiant manquant." });
      return;
    }
    setState({ kind: "loading" });
    const res = await fetchApBill(id);
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      setState({
        kind: "error",
        message:
          res.status === 404 ? "Facture fournisseur introuvable." : res.message,
      });
      return;
    }
    setState({ kind: "ok", data: res.data });
    setActionError(null);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onPost() {
    if (!id) return;
    setBusy(true);
    setActionError(null);
    const res = await postApBill(id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setState({ kind: "ok", data: res.data });
  }

  const onCancel = useCallback(async () => {
    if (!id) return;
    const ok = await confirm({
      risk: "money",
      title: "Annuler cette facture fournisseur ?",
      consequence:
        "Si une écriture GL existe, elle sera contrepassée via Thunder (D273).",
      confirmLabel: "Annuler la facture",
    });
    if (!ok) return;
    setBusy(true);
    setActionError(null);
    const res = await cancelApBill(id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setState({ kind: "ok", data: res.data });
  }, [id, confirm]);

  function openPay() {
    const bill = state.kind === "ok" ? state.data : null;
    if (!bill || bill.status !== "POSTED") return;
    setPayError(null);
    setRasHint(null);
    setRasPreviewAmount(null);
    setPayForm({
      amount: bill.amountTotal,
      method: "BANK_TRANSFER",
      paymentDate: new Date().toISOString().slice(0, 10),
      reference: bill.reference ?? "",
      applyRas: true,
    });
    setPayOpen(true);
    const base = Number(bill.amountTotal);
    void (async () => {
      const res = await fetchFinanceExpertiseHints({
        rasBase: Number.isFinite(base) ? base : undefined,
      });
      if (!res.ok) return;
      if (res.data.rasPreview?.applied) {
        setRasPreviewAmount(res.data.rasPreview.amount);
        setRasHint(
          `RAS Prefs VALIDATED (${res.data.rasPreview.rateBps ?? "—"} bps) : ${formatIntlDecimal(res.data.rasPreview.amount, locale)} TND déduit auto du décaissement (net = montant − RAS). Pas de TEJ transmission.`,
        );
      } else if (!res.data.ras) {
        setRasPreviewAmount(null);
        setRasHint(
          "RAS en attente expert (Préférences) — aucun taux inventé, pas de déduction.",
        );
      }
    })();
  }

  async function submitPay() {
    if (!payForm || !id) return;
    const amount = Number(payForm.amount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError("Montant TND doit être > 0.");
      return;
    }
    setBusy(true);
    setPayError(null);
    setPaySuccess(null);
    const res = await createApPayment({
      apBillId: id,
      amount,
      method: payForm.method,
      paymentDate: payForm.paymentDate,
      reference: payForm.reference.trim() || undefined,
      applyRas: payForm.applyRas,
    });
    setBusy(false);
    if (!res.ok) {
      setPayError(res.message);
      return;
    }
    setPayOpen(false);
    setPayForm(null);
    if (res.data.rasApplied && res.data.taxWithholdingId) {
      setPaySuccess(
        `RAS ${res.data.amountRas ?? "—"} TND — retenue créée dans TEJ Center (à valider).`,
      );
    } else if (res.data.rasApplied) {
      setPaySuccess(`RAS ${res.data.amountRas ?? "—"} TND déduite sur le décaissement.`);
    }
    await load();
  }

  const bill = state.kind === "ok" ? state.data : null;

  const overflowItems = useMemo((): AOverflowItem[] => {
    if (!bill) return [];
    const items: AOverflowItem[] = [];
    if (bill.status === "POSTED") {
      items.push({
        id: "banking",
        label: "Banque",
        onSelect: () => {
          window.location.href = "/finance/banking";
        },
      });
    }
    if (bill.status !== "CANCELLED") {
      items.push({
        id: "cancel",
        label: "Annuler",
        danger: true,
        disabled: busy,
        onSelect: () => void onCancel(),
      });
    }
    return items;
  }, [bill, busy, onCancel]);

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        breadcrumb={
          <Link href="/finance/ap-bills" className="hover:text-a-fg">
            Factures fournisseurs
          </Link>
        }
        kicker="Finance"
        title={bill ? bill.number : "Facture fournisseur"}
        description="AP bill — lignes TVA optionnelles (D276) · RAS auto si Prefs VALIDATED · GL Thunder."
        status={
          bill ? (
            <ABadge tone={apBillBadgeTone(bill.status)}>
              {AP_BILL_STATUS_LABELS[bill.status]}
            </ABadge>
          ) : undefined
        }
        primary={
          bill?.status === "DRAFT" ? (
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void onPost()}
            >
              Poster
            </AButton>
          ) : bill?.status === "POSTED" ? (
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={openPay}
            >
              Décaisser
            </AButton>
          ) : undefined
        }
        more={
          bill ? (
            <div className="flex flex-wrap items-center gap-2">
              <DocumentActions
                filename={`facture-fournisseur-${bill.number}`}
                rows={
                  bill.lines && bill.lines.length > 0
                    ? bill.lines.map((line) => ({
                        numero: line.lineNo,
                        description: line.description,
                        tva: line.taxCode,
                        montant_ht: line.amountHt,
                        taxe: line.amountTax,
                        montant_ttc: line.amountTtc,
                      }))
                    : [
                        {
                          numero: bill.number,
                          fournisseur: bill.vendorName,
                          statut: AP_BILL_STATUS_LABELS[bill.status],
                          date: bill.billDate,
                          echeance: bill.dueDate,
                          montant: bill.amountTotal,
                          decaisse: bill.amountPaid ?? "0.000",
                          devise: bill.currency,
                        },
                      ]
                }
                message={{
                  title: `Facture fournisseur ${bill.number} — ${bill.vendorName}`,
                  lines: [
                    `Statut : ${AP_BILL_STATUS_LABELS[bill.status]}`,
                    `Date facture : ${bill.billDate}`,
                    `Échéance : ${bill.dueDate ?? "—"}`,
                    `Total TTC : ${bill.amountTotal} ${bill.currency}`,
                    `Décaissé : ${bill.amountPaid ?? "0.000"} ${bill.currency}`,
                    `Référence : ${bill.reference ?? "—"}`,
                  ],
                }}
              />
              {overflowItems.length > 0 ? (
                <AOverflowMenu items={overflowItems} />
              ) : null}
            </div>
          ) : undefined
        }
      />

      <APageBody>
        <ExpertiseHintsStrip keys={["tax.ras", "tax.tej"]} />
        {paySuccess ? (
          <p className="mb-3 text-[length:var(--a-text-sm)] text-a-fg">
            {paySuccess}{" "}
            <Link
              href="/tax/tej-center"
              className="text-a-accent hover:underline"
            >
              Ouvrir TEJ Center
            </Link>
          </p>
        ) : null}
        {actionError ? (
          <p className="text-[length:var(--a-text-sm)] text-a-danger">
            {actionError}
          </p>
        ) : null}

        {state.kind === "loading" ? (
          <div className="space-y-3">
            <ASkeleton className="h-8 w-48" />
            <ASkeleton className="h-40 w-full" />
          </div>
        ) : null}

        {state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : null}

        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load()}
          />
        ) : null}

        {bill ? (
          <ADetailGrid
            primary={
              <>
                <APageSection title="Identité">
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Fournisseur
                      </dt>
                      <dd className="text-[length:var(--a-text-sm)]">
                        {bill.vendorName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Libellé
                      </dt>
                      <dd className="text-[length:var(--a-text-sm)]">
                        {bill.label ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Référence
                      </dt>
                      <dd className="a-mono a-tabular text-[length:var(--a-text-sm)]">
                        {bill.reference ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Notes
                      </dt>
                      <dd className="text-[length:var(--a-text-sm)]">
                        {bill.notes ?? "—"}
                      </dd>
                    </div>
                  </dl>
                </APageSection>
                <APageSection title="Montants">
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        HT
                      </dt>
                      <dd className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                        {bill.amountHt ?? "0.000"} {bill.currency}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        TVA
                      </dt>
                      <dd className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                        {bill.amountTax ?? "0.000"} {bill.currency}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Total TTC
                      </dt>
                      <dd className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                        {bill.amountTotal} {bill.currency}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Décaissé
                      </dt>
                      <dd className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                        {bill.amountPaid ?? "0.000"} {bill.currency}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Reste
                      </dt>
                      <dd className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                        {bill.remaining ?? bill.amountTotal} {bill.currency}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Date / échéance
                      </dt>
                      <dd className="a-mono a-tabular text-[length:var(--a-text-sm)]">
                        {bill.billDate}
                        {bill.dueDate ? ` → ${bill.dueDate}` : ""}
                      </dd>
                    </div>
                  </dl>
                </APageSection>
                <APageSection title="Lignes">
                  {(bill.lines?.length ?? 0) === 0 ? (
                    <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                      Aucune ligne TVA — facture TTC as-recorded. GL TVA
                      déductible seulement si Prefs{" "}
                      <span className="a-mono">accounting.gl.vat_input</span>{" "}
                      mappé (jamais inventé).
                    </p>
                  ) : (
                    <ASoftTable>
                      <ASoftThead>
                        <ASoftTr>
                          <ASoftTh>#</ASoftTh>
                          <ASoftTh>Description</ASoftTh>
                          <ASoftTh>TVA</ASoftTh>
                          <ASoftTh numeric>HT</ASoftTh>
                          <ASoftTh numeric>Taxe</ASoftTh>
                          <ASoftTh numeric>TTC</ASoftTh>
                        </ASoftTr>
                      </ASoftThead>
                      <tbody>
                        {bill.lines?.map((l) => (
                          <ASoftTr key={l.id}>
                            <ASoftTd className="a-mono a-tabular">
                              {l.lineNo}
                            </ASoftTd>
                            <ASoftTd>{l.description}</ASoftTd>
                            <ASoftTd className="a-mono text-a-fg-muted">
                              {l.taxCode ?? "—"}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {l.amountHt}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {l.amountTax}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {l.amountTtc}
                            </ASoftTd>
                          </ASoftTr>
                        ))}
                      </tbody>
                    </ASoftTable>
                  )}
                </APageSection>
                <APageSection title="Décaissements liés">
                  {(bill.payments?.length ?? 0) === 0 ? (
                    <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                      Aucun décaissement lié.{" "}
                      {bill.status === "POSTED"
                        ? "Utilisez « Décaisser » (partiel OK)."
                        : "Poster la facture pour décaisser."}
                    </p>
                  ) : (
                    <ASoftTable>
                      <ASoftThead>
                        <ASoftTr>
                          <ASoftTh>N°</ASoftTh>
                          <ASoftTh>Date</ASoftTh>
                          <ASoftTh numeric>Montant</ASoftTh>
                          <ASoftTh>Banque</ASoftTh>
                        </ASoftTr>
                      </ASoftThead>
                      <tbody>
                        {bill.payments?.map((p) => (
                          <ASoftTr key={p.id}>
                            <ASoftTd className="a-mono a-tabular">
                              {p.number}
                            </ASoftTd>
                            <ASoftTd className="a-mono a-tabular">
                              {p.paymentDate}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {p.amount} {p.currency}
                            </ASoftTd>
                            <ASoftTd>
                              <ABadge
                                tone={p.matched ? "success" : "neutral"}
                              >
                                {p.matched ? "Rapproché" : "Ouvert"}
                              </ABadge>
                            </ASoftTd>
                          </ASoftTr>
                        ))}
                      </tbody>
                    </ASoftTable>
                  )}
                </APageSection>
              </>
            }
            context={
              <AContextPanel title="Cycle">
                <ul className="space-y-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
                  <li>
                    Statut :{" "}
                    <span className="text-a-fg">
                      {AP_BILL_STATUS_LABELS[bill.status]}
                    </span>
                  </li>
                  <li>
                    Postée le :{" "}
                    <span className="a-mono a-tabular text-a-fg">
                      {bill.postedAt ? bill.postedAt.slice(0, 10) : "—"}
                    </span>
                  </li>
                  <li>Version : {bill.version}</li>
                  <li>
                    Lien optionnel vers `FinApPayment` · GL Thunder à la
                    validation (TVA déductible si mapping Prefs, D276) /
                    décaissement (RAS D275) · rapprochement banque sans
                    écriture supplémentaire.
                  </li>
                </ul>
              </AContextPanel>
            }
          />
        ) : null}
      </APageBody>

      <ADrawer
        open={payOpen}
        onOpenChange={setPayOpen}
        title="Décaissement lié"
        description="Crée un FinApPayment POSTED lié — GL Dr Fournisseurs / Cr Banque ; split RAS si mapping Prefs (D275)."
      >
        {payForm && bill ? (
          <div className="space-y-3">
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              {bill.number} — {bill.vendorName}
            </p>
            {payError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {payError}
              </p>
            ) : null}
            {rasHint ? (
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {rasHint}{" "}
                <Link
                  href="/settings#expertise"
                  className="text-a-accent hover:underline"
                >
                  Préférences
                </Link>
              </p>
            ) : null}
            {rasPreviewAmount != null && payForm.applyRas ? (
              <p className="a-mono a-tabular text-[length:var(--a-text-sm)]">
                Net estimé :{" "}
                {formatIntlDecimal(
                  Number(payForm.amount.replace(",", ".")) - rasPreviewAmount,
                  locale,
                )}{" "}
                TND
              </p>
            ) : null}
            {rasPreviewAmount != null ? (
              <div className="flex items-center gap-3">
                <ASwitch
                  size="sm"
                  label="Déduire RAS automatiquement"
                  checked={payForm.applyRas}
                  onCheckedChange={(on) =>
                    setPayForm({ ...payForm, applyRas: on })
                  }
                />
                <span className="text-[length:var(--a-text-sm)]">
                  Déduire RAS automatiquement
                </span>
              </div>
            ) : null}
            <label className="block space-y-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Montant base TND * (avant RAS)
              </span>
              <AInput
                value={payForm.amount}
                onChange={(e) =>
                  setPayForm({ ...payForm, amount: e.target.value })
                }
                inputMode="decimal"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Mode
              </span>
              <select
                className="a-underlay w-full rounded-md px-3 py-2 text-[length:var(--a-text-sm)]"
                value={payForm.method}
                onChange={(e) =>
                  setPayForm({ ...payForm, method: e.target.value })
                }
              >
                <option value="BANK_TRANSFER">Virement</option>
                <option value="CHEQUE">Chèque</option>
                <option value="CASH">Espèces</option>
                <option value="OTHER">Autre</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Date
              </span>
              <AInput
                type="date"
                value={payForm.paymentDate}
                onChange={(e) =>
                  setPayForm({ ...payForm, paymentDate: e.target.value })
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Référence
              </span>
              <AInput
                value={payForm.reference}
                onChange={(e) =>
                  setPayForm({ ...payForm, reference: e.target.value })
                }
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <AButton
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => setPayOpen(false)}
              >
                {LAYOUT_ACTIONS.cancel}
              </AButton>
              <AButton
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void submitPay()}
              >
                {LAYOUT_ACTIONS.save}
              </AButton>
            </div>
          </div>
        ) : null}
      </ADrawer>
      {confirmElement}
    </div>
  );
}
