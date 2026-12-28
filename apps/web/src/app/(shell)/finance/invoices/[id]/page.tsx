"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Scale } from "lucide-react";
import {
  ABadge,
  AButton,
  AContextPanel,
  ADetailGrid,
  AErrorState,
  AField,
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
  type AOverflowItem,
  useAConfirm,
} from "@/components/a";
import { ExpertiseHintsStrip } from "@/components/expertise-hints-strip";
import { DocumentActions } from "@/components/document-actions";
import { DispatchDialog } from "@/components/dispatch-dialog";
import { InvoiceWeighDialog } from "@/components/invoice-weigh-dialog";
import {
  INVOICE_STATUS_LABELS,
  cancelInvoice,
  downloadInvoicePdf,
  fetchInvoice,
  fetchInvoiceHistory,
  invoiceBadgeTone,
  issueInvoice,
  updateInvoice,
  type FinInvoice,
  type FinInvoiceHistory,
} from "@/lib/finance";
import { useUiT } from "@/lib/i18n/route-labels";
import {
  downloadTejXml,
  generateTejInvoicePack,
} from "@/lib/tax";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime, formatIntlDecimal } from "@/lib/i18n/format";
import { FULFILLMENT_DOC_LABELS } from "@/lib/customers";
import { softPanel } from "@/lib/d294-ui";
import { useMeGrants } from "@/hooks/use-me-grants";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: FinInvoice }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type DraftLine = {
  key: string;
  lineNo: number;
  description: string;
  qty: string;
  unitPriceHt: string;
  taxCodeId: string;
  productId?: string | null;
  uom: string;
  lot: string;
  discountPct: string;
};

function toDraftLines(inv: FinInvoice): DraftLine[] {
  return inv.lines.map((l) => ({
    key: l.id,
    lineNo: l.lineNo,
    description: l.description,
    qty: l.qty,
    unitPriceHt: l.unitPriceHt,
    taxCodeId: l.taxCodeId,
    productId: l.productId ?? null,
    uom: l.uom ?? "",
    lot: l.lot ?? "",
    discountPct: l.discountPct ?? "",
  }));
}

function decimal(v: string): number {
  return v.trim() === "" ? NaN : Number(v.trim().replace(",", "."));
}

function validDraftLine(line: DraftLine): boolean {
  const qty = decimal(line.qty);
  const price = decimal(line.unitPriceHt);
  const discount = line.discountPct.trim() === "" ? 0 : decimal(line.discountPct);
  return Boolean(line.description.trim()) &&
    Number.isFinite(qty) && qty > 0 &&
    Number.isFinite(price) && price >= 0 &&
    Number.isFinite(discount) && discount >= 0 && discount <= 100;
}

function draftAmount(line: DraftLine): number {
  if (!validDraftLine(line)) return NaN;
  const discount = line.discountPct.trim() === "" ? 0 : decimal(line.discountPct);
  return decimal(line.qty) * decimal(line.unitPriceHt) * (1 - discount / 100);
}

function forecastAmount(amount: number, locale: string): string {
  return Number.isFinite(amount) ? formatIntlDecimal(amount, locale) : "—";
}

const HISTORY_LABELS: Record<string, string> = {
  number: "Numéro", status: "Statut", currency: "Devise",
  fulfillmentDoc: "Document", label: "Libellé", notes: "Notes",
  dueDate: "Échéance", amountHt: "Montant HT", amountTax: "Montant TVA",
  amountFodec: "FODEC", amountTimbre: "Timbre", amountTotal: "Total TTC",
  description: "Description", qty: "Quantité / poids",
  unitPriceHt: "Prix unitaire HT", taxCodeId: "Code TVA (identifiant)",
  productId: "Produit (identifiant)", uom: "Unité", lot: "Lot",
  discountPct: "Remise (%)", amountTtc: "Montant TTC", lineType: "Type de ligne",
  weighAtInvoicing: "Pesée à la facturation", weighedQty: "Poids réel enregistré",
  weighedAt: "Date de pesée", weighedByUserId: "Auteur de la pesée (identifiant)",
};

function historyFieldLabel(key: string): string {
  const line = /^lines\.(\d+)\.(.+)$/.exec(key);
  return line
    ? `Ligne ${line[1]} — ${HISTORY_LABELS[line[2]] ?? line[2]}`
    : HISTORY_LABELS[key] ?? key;
}

function historyValue(value: string | null | undefined): string {
  if (value === undefined) return "Absent du relevé";
  if (value === null) return "Non renseigné";
  return value === "" ? "Vide" : value;
}

export default function FinanceInvoiceFichePage() {
  const locale = useIntlLocale();
  const [confirm, confirmElement] = useAConfirm();
  const { t } = useUiT();
  const params = useParams();
  const router = useRouter();
  const id = typeof params.id === "string" ? params.id : "";
  const { grants } = useMeGrants();
  const canEdit = grants === null || grants.has("finance.ar.write");
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saveConflict, setSaveConflict] = useState(false);
  const [saved, setSaved] = useState(false);
  const [draftLabel, setDraftLabel] = useState("");
  const [draftDueDate, setDraftDueDate] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [weighInvoiceId, setWeighInvoiceId] = useState<string | null>(null);
  const [editRequested, setEditRequested] = useState(false);
  const editMode = editRequested && canEdit && state.kind === "ok" && state.data.status === "DRAFT";
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const initializedEditId = useRef<string | null>(null);
  const loadRequest = useRef(0);
  const [history, setHistory] = useState<FinInvoiceHistory>({ items: [], nextCursor: null });
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyRequest, setHistoryRequest] = useState<{ invoiceId?: string; cursor?: string; revision: number }>({ revision: 0 });

  const load = useCallback(async () => {
    const request = ++loadRequest.current;
    if (!id) {
      setState({ kind: "error", message: "Identifiant manquant." });
      return;
    }
    setState({ kind: "loading" });
    const res = await fetchInvoice(id);
    if (request !== loadRequest.current) return;
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: "Accès à cette facture refusé (403)." });
        return;
      }
      setState({
        kind: "error",
        message: res.status === 404 ? "Facture introuvable." : res.message,
      });
      return;
    }
    setState({ kind: "ok", data: res.data });
    setActionError(null);
    setSaveConflict(false);
    setSaved(false);
    const initialEdit = initializedEditId.current !== id &&
      new URLSearchParams(window.location.search).get("edit") === "1";
    initializedEditId.current = id;
    setDraftLines(toDraftLines(res.data));
    setDraftLabel(res.data.label ?? "");
    setDraftDueDate(res.data.dueDate?.slice(0, 10) ?? "");
    setDraftNotes(res.data.notes ?? "");
    setEditRequested(initialEdit && res.data.status === "DRAFT");
  }, [id]);

  useEffect(() => {
    void load();
    return () => { loadRequest.current += 1; };
  }, [load]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    const cursor = historyRequest.invoiceId === id ? historyRequest.cursor : undefined;
    setHistoryLoading(true);
    setHistoryError(null);
    if (!cursor) {
      setHistory({ items: [], nextCursor: null });
      setHistoryLoaded(false);
    }
    void fetchInvoiceHistory(id, cursor).then((res) => {
      if (!active) return;
      setHistoryLoading(false);
      if (!res.ok) {
        setHistoryError(res.status === 403
          ? "Accès au journal refusé : permission finance.ar.read requise (403)."
          : res.message);
        return;
      }
      setHistory((prev) => ({
        items: cursor
          ? [...prev.items, ...res.data.items.filter((item) => !prev.items.some((existing) => existing.id === item.id))]
          : res.data.items,
        nextCursor: res.data.nextCursor,
      }));
      setHistoryLoaded(true);
    });
    return () => { active = false; };
  }, [id, historyRequest]);

  async function onSaveDraft() {
    if (!id || busy || !editMode || state.kind !== "ok") return;
    const invalidLine = draftLines.find((line) => !validDraftLine(line));
    if (invalidLine) {
      setActionError(`Ligne ${invalidLine.lineNo} : description obligatoire, quantité > 0, PU HT ≥ 0 et remise entre 0 et 100. Saisissez des nombres valides.`);
      return;
    }
    const lines = draftLines.map((line) => ({
      description: line.description,
      qty: decimal(line.qty),
      unitPriceHt: decimal(line.unitPriceHt),
      taxCodeId: line.taxCodeId || undefined,
      productId: line.productId ?? undefined,
      uom: line.uom || undefined,
      lot: line.lot || undefined,
      discountPct: line.discountPct.trim() === "" ? undefined : decimal(line.discountPct),
    }));
    setBusy(true);
    setActionError(null);
    setSaveConflict(false);
    const res = await updateInvoice(id, {
      ...(lines.length > 0 ? { lines } : {}),
      label: draftLabel === (state.data.label ?? "") ? state.data.label ?? undefined : draftLabel,
      dueDate: draftDueDate === (state.data.dueDate?.slice(0, 10) ?? "") ? state.data.dueDate : draftDueDate || null,
      notes: draftNotes === (state.data.notes ?? "") ? state.data.notes : draftNotes || null,
      version: state.data.version,
    });
    setBusy(false);
    if (!res.ok) {
      setSaveConflict(res.status === 409);
      setActionError(res.status === 403
        ? "Modification refusée : permission insuffisante (403). Votre saisie est conservée."
        : res.status === 409
          ? `Conflit : la facture a changé. Votre saisie est conservée. ${res.message}`
          : res.message);
      return;
    }
    setState({ kind: "ok", data: res.data });
    setEditRequested(false);
    setSaved(true);
    setHistoryRequest((prev) => ({ invoiceId: id, revision: prev.revision + 1 }));
  }

  function enterEditMode() {
    if (busy || editMode || !canEdit || state.kind !== "ok" || state.data.status !== "DRAFT") return;
    setDraftLines(toDraftLines(state.data));
    setDraftLabel(state.data.label ?? "");
    setDraftDueDate(state.data.dueDate?.slice(0, 10) ?? "");
    setDraftNotes(state.data.notes ?? "");
    setActionError(null);
    setSaveConflict(false);
    setSaved(false);
    setEditRequested(true);
  }

  async function onIssue() {
    if (!id || busy || editMode || state.kind !== "ok" || state.data.status !== "DRAFT") return;
    setBusy(true);
    setActionError(null);
    const res = await issueInvoice(id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setState({ kind: "ok", data: res.data });
    if (res.data.taxWithholdingId) {
      setActionError(null);
    }
  }

  const onTejInvoicePack = useCallback(async () => {
    if (!id) return;
    setBusy(true);
    setActionError(null);
    const res = await generateTejInvoicePack(id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    downloadTejXml(res.data);
  }, [id]);

  const onCancel = useCallback(async () => {
    if (!id || busy || editMode) return;
    const ok = await confirm({
      risk: "money",
      title: "Annuler cette facture ?",
      consequence:
        "La créance ouverte sera clôturée et le GL décomptabilisé via Thunder.",
      confirmLabel: "Annuler la facture",
    });
    if (!ok) return;
    setBusy(true);
    setActionError(null);
    const res = await cancelInvoice(id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setState({ kind: "ok", data: res.data });
  }, [id, busy, editMode, confirm]);

  const onPdf = useCallback(async () => {
    if (!id) return;
    setBusy(true);
    setActionError(null);
    const res = await downloadInvoicePdf(id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.message);
    }
  }, [id]);

  const inv = state.kind === "ok" ? state.data : null;
  const loadedInvoiceId = inv?.id;

  useEffect(() => {
    if (loadedInvoiceId && window.location.hash === "#invoice-history") {
      document.getElementById("invoice-history")?.scrollIntoView();
    }
  }, [loadedInvoiceId]);

  const overflowItems = useMemo((): AOverflowItem[] => {
    if (!inv) return [];
    const items: AOverflowItem[] = [];
    if (inv.status === "ISSUED") {
      items.push({
        id: "pdf",
        label: t("Télécharger PDF"),
        disabled: busy,
        onSelect: () => void onPdf(),
      });
      items.push({
        id: "credit-note",
        label: "Avoir",
        onSelect: () =>
          router.push(
            `/finance/credit-notes?invoiceId=${encodeURIComponent(inv.id)}`,
          ),
      });
      items.push({
        id: "tej",
        label: "TEJ Center",
        onSelect: () => router.push("/tax/tej-center"),
      });
      if (inv.taxWithholdingId) {
        items.push({
          id: "tej-pack",
          label: "XML TEJ facture",
          disabled: busy,
          onSelect: () => void onTejInvoicePack(),
        });
      }
    }
    if (inv.status === "DRAFT" || inv.status === "ISSUED") {
      items.push({
        id: "cancel",
        label: "Annuler",
        danger: true,
        disabled: busy || editMode,
        onSelect: () => void onCancel(),
      });
    }
    return items;
  }, [inv, busy, editMode, router, t, onCancel, onPdf, onTejInvoicePack]);

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        breadcrumb={
          <Link href="/finance/invoices" className="hover:text-a-fg">
            Factures
          </Link>
        }
        kicker={
          inv
            ? FULFILLMENT_DOC_LABELS[inv.fulfillmentDoc ?? "DELIVERY_NOTE"]
            : "Finance"
        }
        title={inv ? inv.number : "Document"}
        description="Fiche — HT/TVA/FODEC/timbre/TTC as-recorded (D224)."
        status={
          inv ? (
            <ABadge tone={invoiceBadgeTone(inv.status)}>
              {INVOICE_STATUS_LABELS[inv.status]}
            </ABadge>
          ) : undefined
        }
        primary={
          inv?.status === "DRAFT" ? (
            <div className="flex flex-wrap gap-2">
              {canEdit ? (
                <AButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy || editMode}
                  onClick={enterEditMode}
                >
                  Modifier
                </AButton>
              ) : null}
              <AButton
                type="button"
                size="sm"
                disabled={busy || editMode}
                onClick={() => void onIssue()}
              >
                Émettre
              </AButton>
            </div>
          ) : inv?.status === "ISSUED" ? (
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void onPdf()}
            >
              {t("Télécharger PDF")}
            </AButton>
          ) : undefined
        }
        more={
          <div className="flex flex-wrap items-center gap-2">
            {inv && canEdit && !editMode && inv.status !== "CANCELLED" && inv.lines.some((line) => line.weighAtInvoicing) ? (
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                className="size-8 px-0"
                aria-label="Pesée"
                title="Saisir les poids"
                disabled={busy}
                onClick={() => setWeighInvoiceId(inv.id)}
              >
                <Scale className="size-4" aria-hidden />
              </AButton>
            ) : null}
            {inv ? (
              <DocumentActions
                withSend={inv.status === "ISSUED"}
                filename={`facture-${inv.number}`}
                rows={inv.lines.map((l) => ({
                  ligne: l.lineNo,
                  description: l.description,
                  quantite: l.qty,
                  prixUnitaireHT: l.unitPriceHt,
                  codeTVA: l.taxCode ?? "",
                  montantHT: l.amountHt,
                  montantTVA: l.amountTax,
                  montantTTC: l.amountTtc,
                }))}
                message={{
                  title: `Facture ${inv.number} — ${inv.customerName ?? inv.customerCode ?? "Client"}`,
                  lines: [
                    `Statut : ${INVOICE_STATUS_LABELS[inv.status]}`,
                    `Total HT : ${inv.amountHt} ${inv.currency}`,
                    `Total TVA : ${inv.amountTax} ${inv.currency}`,
                    `Total TTC : ${inv.amountTotal} ${inv.currency}`,
                    ...(inv.dueDate ? [`Échéance : ${inv.dueDate}`] : []),
                  ],
                }}
                link={
                  typeof window !== "undefined" ? window.location.href : undefined
                }
                {...(inv.status === "ISSUED"
                  ? {
                      onDispatch: () => setDispatchOpen(true),
                      dispatchLabel: "Envoyer au client…",
                    }
                  : {})}
              />
            ) : null}
            {overflowItems.length > 0 ? (
              <AOverflowMenu items={overflowItems} />
            ) : null}
          </div>
        }
      />

      <APageBody>
        <ExpertiseHintsStrip keys={["tax.fodec", "tax.timbre", "tax.ras", "tax.tej"]} />

        {inv?.taxWithholdingId ? (
          <div className={`${softPanel} mb-4 flex flex-wrap items-center gap-3 p-4`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/tej-logo.png"
              alt="Tej"
              className="h-10 w-auto object-contain"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[length:var(--a-text-sm)] font-medium">
                RAS client liée — TEJ Center
              </p>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Retenue créée à l’émission (Prefs tax.ras). Valider / certificat /
                XML dans TEJ Center. Transmission DISABLED.
              </p>
            </div>
            <AButton
              type="button"
              size="sm"
              onClick={() => router.push("/tax/tej-center")}
            >
              Ouvrir TEJ Center
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void onTejInvoicePack()}
            >
              XML facture
            </AButton>
          </div>
        ) : null}

        {actionError ? (
          <div role="alert" className="space-y-2 text-[length:var(--a-text-sm)] text-a-danger">
            <p>{actionError}</p>
            {saveConflict ? (
              <AButton type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void load()}>
                Abandonner la saisie et recharger la facture
              </AButton>
            ) : null}
          </div>
        ) : null}
        {saved ? (
          <p role="status" className={`${softPanel} text-[length:var(--a-text-sm)] text-a-success`}>
            Modifications enregistrées et tracées dans le journal.{" "}
            <Link href="#invoice-history" className="text-a-accent hover:underline">Voir le journal</Link>
          </p>
        ) : null}
        {editMode ? (
          <p role="alert" className={`${softPanel} text-[length:var(--a-text-sm)] text-a-warning`}>
            Toute modification est enregistrée dans le journal avec votre identité, la date et les valeurs avant/après.
          </p>
        ) : null}
        {inv && inv.status !== "DRAFT" ? (
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            {inv.status === "ISSUED" ? "Facture émise verrouillée." : "Facture annulée verrouillée."} Seuls les brouillons sont modifiables.
          </p>
        ) : inv && !canEdit ? (
          <p role="alert" className="text-[length:var(--a-text-sm)] text-a-danger">
            Modification non autorisée : permission finance.ar.write requise.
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

        {inv ? (
          <ADetailGrid
            primary={
              <>
                <APageSection title="Identité">
                  <span className="mb-3 inline-block a-mono text-[length:var(--a-text-sm)] text-a-fg-muted">
                    v{inv.version}
                  </span>
                  <dl className="grid gap-3 text-[length:var(--a-text-sm)] sm:grid-cols-2">
                    <div>
                      <dt className="text-a-fg-muted">Document</dt>
                      <dd>
                        {
                          FULFILLMENT_DOC_LABELS[
                            inv.fulfillmentDoc ?? "DELIVERY_NOTE"
                          ]
                        }
                      </dd>
                    </div>
                    <div>
                      <dt className="text-a-fg-muted">Client</dt>
                      <dd>
                        {inv.customerName ?? "—"}{" "}
                        <span className="a-mono text-a-fg-muted">
                          {inv.customerCode}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-a-fg-muted">Libellé</dt>
                      <dd>
                        {editMode ? (
                          <AInput aria-label="Libellé" value={draftLabel} disabled={busy} onChange={(e) => setDraftLabel(e.target.value)} />
                        ) : inv.label ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-a-fg-muted">Échéance</dt>
                      <dd className="a-mono">
                        {editMode ? (
                          <AInput type="date" aria-label="Échéance" value={draftDueDate} disabled={busy} onChange={(e) => setDraftDueDate(e.target.value)} />
                        ) : inv.dueDate ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-a-fg-muted">Émise le</dt>
                      <dd className="a-mono">
                        {inv.issuedAt ? inv.issuedAt.slice(0, 10) : "—"}
                      </dd>
                    </div>
                    {inv.salesOrderId ? (
                      <div>
                        <dt className="text-a-fg-muted">Commande</dt>
                        <dd>
                          <Link
                            href={`/sales/${inv.salesOrderId}`}
                            className="text-a-accent hover:underline"
                          >
                            Ouvrir Sales
                          </Link>
                        </dd>
                      </div>
                    ) : null}
                    {inv.openItemId ? (
                      <div>
                        <dt className="text-a-fg-muted">Créance AR</dt>
                        <dd>
                          <Link
                            href="/finance"
                            className="a-mono text-a-accent hover:underline"
                          >
                            {inv.openItemId.slice(0, 8)}…
                          </Link>
                        </dd>
                      </div>
                    ) : null}
                    {!editMode && inv.notes ? (
                      <div className="sm:col-span-2">
                        <dt className="text-a-fg-muted">Notes</dt>
                        <dd className="whitespace-pre-wrap break-words">{inv.notes}</dd>
                      </div>
                    ) : null}
                  </dl>
                  {editMode ? (
                    <AField label="Notes" htmlFor="invoice-notes">
                      <textarea
                        id="invoice-notes"
                        className="w-full rounded-[var(--a-radius-sm)] border border-a-line bg-a-surface px-3 py-2 text-[length:var(--a-text-sm)] disabled:opacity-50"
                        rows={4}
                        value={draftNotes}
                        disabled={busy}
                        onChange={(e) => setDraftNotes(e.target.value)}
                      />
                    </AField>
                  ) : null}
                </APageSection>

                <APageSection
                  title="Lignes"
                  action={
                    inv.status === "DRAFT" && canEdit && !editMode ? (
                      <AButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={enterEditMode}
                      >
                        Modifier
                      </AButton>
                    ) : undefined
                  }
                >
                  {editMode ? (
                    <div className="space-y-4">
                      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        Modifiez les lignes existantes, y compris la quantité / poids.
                        TVA / FODEC / timbre / TTC sont recalculés à l’enregistrement.
                        Le client, la devise et les codes TVA sont conservés.
                      </p>
                      <ASoftTable>
                        <ASoftThead>
                          <ASoftTr>
                            <ASoftTh>#</ASoftTh>
                            <ASoftTh>Description</ASoftTh>
                            <ASoftTh>Unité</ASoftTh>
                            <ASoftTh>Lot</ASoftTh>
                            <ASoftTh numeric>Qté / poids</ASoftTh>
                            <ASoftTh numeric>PU HT</ASoftTh>
                            <ASoftTh numeric>Remise %</ASoftTh>
                            <ASoftTh numeric>HT ligne</ASoftTh>
                          </ASoftTr>
                        </ASoftThead>
                        <tbody>
                          {draftLines.map((l, idx) => (
                            <ASoftTr key={l.key}>
                              <ASoftTd className="a-mono">{l.lineNo}</ASoftTd>
                              {([
                                ["description", "Description", false],
                                ["uom", "Unité", false],
                                ["lot", "Lot", false],
                                ["qty", "Quantité / poids", true],
                                ["unitPriceHt", "PU HT", true],
                                ["discountPct", "Remise (%)", true],
                              ] as const).map(([field, label, numeric]) => (
                                <ASoftTd key={field} numeric={numeric}>
                                  <AInput
                                    className={field === "description" ? "min-w-48" : `a-mono w-24 ${numeric ? "a-tabular text-right" : ""}`}
                                    aria-label={`Ligne ${l.lineNo} — ${label}`}
                                    inputMode={numeric ? "decimal" : "text"}
                                    value={l[field]}
                                    disabled={busy}
                                    onChange={(e) => setDraftLines((prev) => prev.map((line, i) =>
                                      i === idx ? { ...line, [field]: e.target.value } : line,
                                    ))}
                                  />
                                </ASoftTd>
                              ))}
                              <ASoftTd
                                numeric
                                className="a-mono a-tabular font-medium"
                              >
                                {forecastAmount(draftAmount(l), locale)}
                              </ASoftTd>
                            </ASoftTr>
                          ))}
                        </tbody>
                      </ASoftTable>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="a-mono a-tabular text-[length:var(--a-text-sm)] font-medium">
                          Total HT (prévision) :{" "}
                          {draftLines.length > 0
                            ? forecastAmount(draftLines.reduce((acc, line) => acc + draftAmount(line), 0), locale)
                            : inv.amountHt}{" "}
                          {inv.currency}
                        </p>
                        <div className="flex gap-2">
                          <AButton
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => {
                              setEditRequested(false);
                              setActionError(null);
                              setSaveConflict(false);
                            }}
                          >
                            Annuler
                          </AButton>
                          <AButton
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => void onSaveDraft()}
                          >
                            {busy ? "…" : "Enregistrer"}
                          </AButton>
                        </div>
                      </div>
                    </div>
                  ) : (
                    (inv.lines?.length ?? 0) > 0 ? (
                    <ASoftTable>
                      <ASoftThead>
                        <ASoftTr>
                          <ASoftTh>#</ASoftTh>
                          <ASoftTh>Description</ASoftTh>
                          <ASoftTh>Unité</ASoftTh>
                          <ASoftTh>Lot</ASoftTh>
                          <ASoftTh numeric>Qté</ASoftTh>
                          <ASoftTh numeric>PU HT</ASoftTh>
                          <ASoftTh numeric>Remise %</ASoftTh>
                          <ASoftTh>TVA</ASoftTh>
                          <ASoftTh numeric>HT</ASoftTh>
                          <ASoftTh numeric>Taxe</ASoftTh>
                          <ASoftTh numeric>TTC</ASoftTh>
                        </ASoftTr>
                      </ASoftThead>
                      <tbody>
                        {inv.lines.map((l) => (
                          <ASoftTr key={l.id}>
                            <ASoftTd className="a-mono">{l.lineNo}</ASoftTd>
                            <ASoftTd>{l.description}</ASoftTd>
                            <ASoftTd>{l.uom ?? "—"}</ASoftTd>
                            <ASoftTd className="a-mono text-a-fg-muted">
                              {l.lot ?? "—"}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {l.qty}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {l.unitPriceHt}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {l.discountPct ?? "—"}
                            </ASoftTd>
                            <ASoftTd className="a-mono text-a-fg-muted">
                              {l.taxCode ?? "—"}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {l.amountHt}
                            </ASoftTd>
                            <ASoftTd numeric className="a-mono a-tabular">
                              {l.amountTax}
                            </ASoftTd>
                            <ASoftTd
                              numeric
                              className="a-mono a-tabular font-medium"
                            >
                              {l.amountTtc}
                            </ASoftTd>
                          </ASoftTr>
                        ))}
                      </tbody>
                    </ASoftTable>
                  ) : (
                    <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                      Aucune ligne (facture legacy).
                    </p>
                  ))}
                </APageSection>
              </>
            }
            context={
              <AContextPanel title="Synthèse">
                <dl className="space-y-3 text-[length:var(--a-text-sm)]">
                  <div>
                    <dt className="text-a-fg-muted">HT</dt>
                    <dd className="a-mono a-tabular font-medium">
                      {inv.amountHt}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">TVA</dt>
                    <dd className="a-mono a-tabular">{inv.amountTax}</dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">FODEC</dt>
                    <dd className="a-mono a-tabular">
                      {inv.amountFodec ?? "0.000"}
                      {!inv.expertiseApplied?.fodec ? (
                        <span className="ml-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          (off)
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">Timbre</dt>
                    <dd className="a-mono a-tabular">
                      {inv.amountTimbre ?? "0.000"}
                      {!inv.expertiseApplied?.timbre ? (
                        <span className="ml-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                          (off)
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">TTC</dt>
                    <dd className="a-mono a-tabular text-[length:var(--a-text-base)] font-medium">
                      {inv.amountTotal} {inv.currency}
                    </dd>
                  </div>
                  <p className="pt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
                    Calcul général : HT + TVA + FODEC + timbre. RAS / TEJ →{" "}
                    <Link
                      href="/tax"
                      className="text-a-accent hover:underline"
                    >
                      Fiscalité
                    </Link>{" "}
                    /{" "}
                    <Link
                      href="/settings#expertise"
                      className="text-a-accent hover:underline"
                    >
                      Prefs
                    </Link>
                    .
                  </p>
                </dl>
              </AContextPanel>
            }
          />
        ) : null}

        <div id="invoice-history" className="scroll-mt-6">
          <APageSection title="Journal des modifications">
            {history.items.length > 0 ? (
              <div className="space-y-4">
                {history.items.map((entry) => {
                  const changedKeys = [...new Set([...Object.keys(entry.before), ...Object.keys(entry.after)])]
                    .filter((key) => key !== "version" && entry.before[key] !== entry.after[key])
                    .sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
                  return (
                    <article key={entry.id} className="space-y-3 border-b border-a-line pb-4 last:border-b-0">
                      <div className="flex flex-wrap items-center gap-2 text-[length:var(--a-text-sm)]">
                        <ABadge tone="warning">Facture modifiée</ABadge>
                        <span>{entry.actorName ?? entry.actorUserId ?? "Auteur non renseigné"}</span>
                        <time dateTime={entry.occurredAt}>
                          {formatIntlDateTime(entry.occurredAt, locale)}
                        </time>
                        <span className="a-mono">Version {entry.before.version ?? "—"} → {entry.after.version ?? "—"}</span>
                      </div>
                      {changedKeys.length === 0 ? (
                        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">Enregistrement sans changement de valeur.</p>
                      ) : (
                        <details>
                          <summary className="cursor-pointer text-[length:var(--a-text-sm)] text-a-accent">
                            Détails des valeurs avant / après ({changedKeys.length})
                          </summary>
                          <ASoftTable className="mt-3">
                            <ASoftThead>
                              <ASoftTr><ASoftTh>Champ</ASoftTh><ASoftTh>Avant</ASoftTh><ASoftTh>Après</ASoftTh></ASoftTr>
                            </ASoftThead>
                            <tbody>
                              {changedKeys.map((key) => (
                                <ASoftTr key={key}>
                                  <ASoftTd>{historyFieldLabel(key)}</ASoftTd>
                                  <ASoftTd className="whitespace-pre-wrap break-words">{historyValue(entry.before[key])}</ASoftTd>
                                  <ASoftTd className="whitespace-pre-wrap break-words">{historyValue(entry.after[key])}</ASoftTd>
                                </ASoftTr>
                              ))}
                            </tbody>
                          </ASoftTable>
                        </details>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : historyLoaded && !historyLoading && !historyError ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">Aucune modification journalisée depuis l’activation du suivi.</p>
            ) : null}
            {historyLoading ? (
              <p role="status" className="text-[length:var(--a-text-sm)] text-a-fg-muted">Chargement du journal…</p>
            ) : null}
            {historyError ? (
              <div role="alert" className="space-y-2 text-[length:var(--a-text-sm)] text-a-danger">
                <p>{historyError}</p>
                <AButton type="button" variant="secondary" size="sm" disabled={historyLoading} onClick={() => setHistoryRequest((prev) => ({ ...prev, revision: prev.revision + 1 }))}>
                  Réessayer le chargement du journal
                </AButton>
              </div>
            ) : null}
            {history.nextCursor && !historyError ? (
              <AButton type="button" variant="secondary" size="sm" disabled={historyLoading} onClick={() => setHistoryRequest((prev) => ({ invoiceId: id, cursor: history.nextCursor ?? undefined, revision: prev.revision + 1 }))}>
                Charger plus
              </AButton>
            ) : null}
          </APageSection>
        </div>
      </APageBody>

      <InvoiceWeighDialog
        open={weighInvoiceId === id && weighInvoiceId !== null}
        invoiceId={weighInvoiceId}
        onOpenChange={(open) => { if (!open) setWeighInvoiceId(null); }}
        onSaved={(updated) => {
          setState({ kind: "ok", data: updated });
          setActionError(null);
          setSaveConflict(false);
          setSaved(true);
          setHistoryRequest((prev) => ({ invoiceId: updated.id, revision: prev.revision + 1 }));
          setWeighInvoiceId(null);
        }}
      />
      {inv ? (
        <DispatchDialog
          open={dispatchOpen}
          onOpenChange={setDispatchOpen}
          target={{
            kind: "invoice",
            id: inv.id,
            label: `Facture ${inv.number} · ${inv.customerName ?? inv.customerCode ?? "client"}`,
          }}
        />
      ) : null}
      {confirmElement}
    </div>
  );
}
