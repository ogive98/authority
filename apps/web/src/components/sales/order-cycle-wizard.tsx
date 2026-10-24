"use client";

import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Printer,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AButton,
  ACombobox,
  ADialog,
  AFormSection,
  AInput,
  AOverflowMenu,
  AWorkflowStepper,
} from "@/components/a";
import { useMeGrants } from "@/hooks/use-me-grants";
import { fetchCustomer, suggestCustomerPrice } from "@/lib/customers";
import {
  createInvoice,
  fetchInvoices,
  issueInvoice,
  type FinInvoice,
} from "@/lib/finance";
import { fetchWarehouses } from "@/lib/inventory";
import {
  controlWorksheet,
  createWorksheet,
  fetchWorksheets,
  prepareWorksheet,
  weighWorksheet,
  type Worksheet,
} from "@/lib/production";
import {
  createSalesOrder,
  fetchIntakeSettings,
  fetchPreparationSheet,
  fetchSalesDrivers,
  searchCustomers,
  searchProducts,
  type SalesIntakeSettings,
  type SalesOrder,
  type SalesPreparationSheet,
  type SalesPreparationTotals,
} from "@/lib/sales";
import { cn } from "@/lib/utils";

const WIZARD_STEPS = [
  { id: "order", label: "Commande" },
  { id: "prep", label: "Préparation" },
  { id: "weigh", label: "Pesée" },
  { id: "control", label: "Contrôle" },
  { id: "invoice", label: "Facturation" },
];

const ORDER_WIZARD_PERMISSION = "sales.order.wizard";

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

type LineDraft = {
  key: string;
  productId: string | null;
  productLabel: string;
  qty: string;
  unitPrice: string;
  discountPct: string;
};

function newLine(key: string): LineDraft {
  return {
    key,
    productId: null,
    productLabel: "",
    qty: "1",
    unitPrice: "",
    discountPct: "",
  };
}

function lineNetTotal(qty: string, unitPrice: string, discountPct: string): number {
  const q = Number(qty.replace(",", "."));
  const p = Number(unitPrice.replace(",", "."));
  const d = Number(discountPct.replace(",", ".") || "0");
  if (!Number.isFinite(q) || !Number.isFinite(p)) return 0;
  return q * p * (1 - (Number.isFinite(d) ? d : 0) / 100);
}

/** D336 — la feuille de préparation ne montre que des quantités, jamais d'argent. */
function qtyByUomLabel(totals: SalesPreparationTotals): string {
  return (
    totals.qtyByUom
      .map((q) => `${q.ordered}${q.uom ? ` ${q.uom}` : ""}`)
      .join(" + ") || "—"
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseQty(value: string): number {
  return Number(value.replace(",", "."));
}

function formatQty(value: number): string {
  return Number(value.toFixed(3)).toString();
}

/** D336 — récap marchandises d'un livreur : chaque produit avec sa quantité totale. */
function productTotals(orders: Array<SalesPreparationSheet["drivers"][number]["orders"][number]>): Array<{
  productId: string;
  label: string;
  uom: string | null;
  total: number;
}> {
  const map = new Map<
    string,
    { productId: string; label: string; uom: string | null; total: number }
  >();
  for (const o of orders) {
    for (const l of o.lines) {
      const entry = map.get(l.productId);
      if (entry) {
        entry.total += parseQty(l.qty);
      } else {
        map.set(l.productId, {
          productId: l.productId,
          label: `${l.sku ? `${l.sku} — ` : ""}${l.name ?? "Article"}`,
          uom: l.uom,
          total: parseQty(l.qty),
        });
      }
    }
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * D336 — feuille nominative d'un livreur : commandes de tous ses clients,
 * champ de confirmation par ligne, récap marchandises par produit, signatures.
 */
function driverSectionHtml(d: SheetDriver): string {
  const rows = d.clients
    .map((c) => {
      const orders = d.orders.filter((o) => o.customerId === c.customerId);
      const numbers = orders.map((o) => o.number).join(", ");
      const head = `<tr class="client"><td colspan="3">${escapeHtml(
        c.customerName ?? c.customerCode ?? "Client",
      )} — ${orders.length} cmd${numbers ? ` (${escapeHtml(numbers)})` : ""}</td></tr>`;
      const body = orders
        .flatMap((o) => o.lines)
        .map((l) => {
          const label = `${l.sku ? `${l.sku} — ` : ""}${l.name ?? "Article"}${
            l.uom ? ` (${l.uom})` : ""
          }`;
          return `<tr><td>${escapeHtml(label)}</td><td class="qty">${escapeHtml(
            l.qty,
          )}</td><td class="box"></td></tr>`;
        })
        .join("");
      return head + body;
    })
    .join("");
  const recapRows = productTotals(d.orders)
    .map(
      (p) =>
        `<tr><td>${escapeHtml(p.label)}</td><td class="qty">${escapeHtml(
          formatQty(p.total),
        )}${p.uom ? ` ${escapeHtml(p.uom)}` : ""}</td><td class="box"></td></tr>`,
    )
    .join("");
  return `<section class="driver">
<h2>Feuille de préparation — Livreur : ${escapeHtml(d.driverLabel)}</h2>
<table>
<thead><tr><th>Client / Produit</th><th class="qty">Qté</th><th class="box">Livreur — poids / OK / non dispo.</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<h3>Marchandises à préparer</h3>
<table>
<thead><tr><th>Produit</th><th class="qty">Total</th><th class="box">Pesé / écart</th></tr></thead>
<tbody>${recapRows}</tbody>
</table>
<div class="signatures"><span>Signature livreur : ______________</span><span>Signature préparateur : ______________</span></div>
</section>`;
}

function sheetDocHtml(opts: {
  h1: string;
  sub: string;
  body: string;
}): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8" />
<title>${escapeHtml(opts.h1)}</title>
<style>
@page { size: A4 portrait; margin: 10mm; }
html, body { margin: 0; }
body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; padding: 6mm; }
h1 { font-size: 14pt; margin: 0; }
h2 { font-size: 12pt; margin: 0 0 2mm; }
h3 { font-size: 10pt; margin: 3mm 0 1mm; text-transform: uppercase; }
.sub { font-size: 9pt; color: #333; margin: 1mm 0 4mm; }
section.driver, section.control { page-break-after: always; }
section:last-of-type { page-break-after: auto; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; }
th, td { border: 1px solid #000; padding: 2mm 2.5mm; text-align: left; vertical-align: top; }
th { font-size: 8.5pt; text-transform: uppercase; }
th.qty, td.qty { text-align: right; white-space: nowrap; width: 16mm; }
th.box, td.box { width: 38mm; }
td.small { font-size: 9pt; }
tr.client td { background: #eee; font-weight: 700; }
.signatures { display: flex; justify-content: space-between; gap: 8mm; font-size: 9pt; margin-top: 4mm; }
</style>
</head>
<body>
<h1>${escapeHtml(opts.h1)}</h1>
<p class="sub">${escapeHtml(opts.sub)}</p>
${opts.body}
</body>
</html>`;
}

function writePrintWindow(html: string): boolean {
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  window.setTimeout(() => {
    try {
      win.focus();
      win.print();
    } catch {
      /* aperçu refusé par le navigateur — la feuille reste imprimable depuis l'onglet ouvert */
    }
  }, 250);
  return true;
}

type SheetDriver = SalesPreparationSheet["drivers"][number];

/** D336 — impression d'une seule feuille nominative (un livreur). */
function openDriverPrint(d: SheetDriver, date: string): boolean {
  if (d.orders.length === 0) return false;
  return writePrintWindow(
    sheetDocHtml({
      h1: `Feuille de préparation — AUTHORITY — ${d.driverLabel}`,
      sub: `Date : ${date} · Commandes confirmées · Le livreur confirme chaque ligne (poids, OK, non disponible…).`,
      body: driverSectionHtml(d),
    }),
  );
}

/**
 * D336 — impression complète : une feuille nominative par livreur, puis la
 * feuille de contrôle globale (produit · détail par livreur · total · contrôle).
 * Retourne false si la pop-up est bloquée.
 */
function openPreparationPrint(sheet: SalesPreparationSheet): boolean {
  const date = sheet.date ?? todayIsoDate();
  const sections = sheet.drivers
    .filter((d) => d.orders.length > 0)
    .map((d) => driverSectionHtml(d))
    .join("");

  const controlRows = (() => {
    const byProduct = new Map<
      string,
      {
        label: string;
        uom: string | null;
        perDriver: Array<{ driver: string; qty: number }>;
        total: number;
      }
    >();
    for (const d of sheet.drivers) {
      for (const p of productTotals(d.orders)) {
        let entry = byProduct.get(p.productId);
        if (!entry) {
          entry = { label: p.label, uom: p.uom, perDriver: [], total: 0 };
          byProduct.set(p.productId, entry);
        }
        entry.perDriver.push({ driver: d.driverLabel, qty: p.total });
        entry.total += p.total;
      }
    }
    return [...byProduct.values()]
      .sort((a, b) => a.label.localeCompare(b.label))
      .map(
        (p) => `<tr><td>${escapeHtml(p.label)}</td><td class="small">${escapeHtml(
          p.perDriver.map((x) => `${x.driver} ${formatQty(x.qty)}`).join(" · "),
        )}</td><td class="qty">${escapeHtml(formatQty(p.total))}${
          p.uom ? ` ${escapeHtml(p.uom)}` : ""
        }</td><td class="box"></td></tr>`,
      )
      .join("");
  })();
  const controlSection =
    controlRows.length > 0
      ? `<section class="control">
<h2>Feuille de contrôle — marchandises du jour</h2>
<p class="sub">Tous livreurs confondus — le préparateur vérifie chaque produit et note les écarts.</p>
<table>
<thead><tr><th>Produit</th><th>Par livreur</th><th class="qty">Total</th><th class="box">Contrôle / écart</th></tr></thead>
<tbody>${controlRows}</tbody>
</table>
<div class="signatures"><span>Préparateur : ______________</span><span>Responsable : ______________</span></div>
</section>`
      : "";

  return writePrintWindow(
    sheetDocHtml({
      h1: "Feuilles de préparation — AUTHORITY",
      sub: `Date : ${date} · Une feuille par livreur (clients, marchandises à préparer, signatures) + feuille de contrôle en fin. Le livreur confirme chaque ligne (poids, OK, non disponible…).`,
      body: `${sections || "<p>Aucune commande confirmée.</p>"}${controlSection}`,
    }),
  );
}

/** D336 — bouton d'en-tête + popup du cycle guidé de prise de commandes. */
export function OrderCycleWizardHost() {
  const { grants } = useMeGrants();
  const [open, setOpen] = useState(false);
  if (grants != null && !grants.has(ORDER_WIZARD_PERMISSION)) return null;
  return (
    <>
      <AButton
        type="button"
        size="sm"
        variant="outline"
        className="hidden sm:inline-flex"
        onClick={() => setOpen(true)}
      >
        <ClipboardList className="size-4" aria-hidden />
        Cycle commandes
      </AButton>
      <OrderCycleWizard open={open} onOpenChange={setOpen} />
    </>
  );
}

function OrderCycleWizard({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);

  const [settings, setSettings] = useState<SalesIntakeSettings | null>(null);
  const [warehouses, setWarehouses] = useState<
    { id: string; code: string; name: string }[]
  >([]);
  const [drivers, setDrivers] = useState<
    { id: string; displayName: string; deliveryZoneId: string | null }[]
  >([]);

  const [customerLabel, setCustomerLabel] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerOpts, setCustomerOpts] = useState<
    { id: string; label: string; hint?: string }[]
  >([]);
  const [customerLoading, setCustomerLoading] = useState(false);
  const customerReqSeq = useRef(0);

  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [requestedDate, setRequestedDate] = useState(todayIsoDate());
  const [driverId, setDriverId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([newLine("l1")]);
  const [productOptsByKey, setProductOptsByKey] = useState<
    Record<string, { id: string; label: string; hint?: string }[]>
  >({});
  const [productLoadingKey, setProductLoadingKey] = useState<string | null>(
    null,
  );
  const productReqSeq = useRef<Record<string, number>>({});

  const [order, setOrder] = useState<SalesOrder | null>(null);
  const [sheet, setSheet] = useState<SalesPreparationSheet | null>(null);
  const [worksheet, setWorksheet] = useState<Worksheet | null>(null);
  const [weighDrafts, setWeighDrafts] = useState<Record<string, string>>({});
  const [controlNote, setControlNote] = useState("");
  const [invoice, setInvoice] = useState<FinInvoice | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshCustomers = useCallback((qText: string) => {
    const seq = ++customerReqSeq.current;
    setCustomerLoading(true);
    void searchCustomers(qText).then((res) => {
      if (seq !== customerReqSeq.current) return;
      setCustomerLoading(false);
      if (!res.ok) {
        setCustomerOpts([]);
        return;
      }
      setCustomerOpts(
        res.items.map((c) => ({
          id: c.id,
          label: c.nickname
            ? `${c.nickname} · ${c.code}`
            : `${c.code} — ${c.legalName}`,
          hint: c.nickname ? c.legalName : undefined,
        })),
      );
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setDone(false);
    setCustomerLabel("");
    setCustomerId(null);
    setCustomerOpts([]);
    setWarehouseId(null);
    setRequestedDate(todayIsoDate());
    setDriverId(null);
    setNotes("");
    setLines([newLine(`l${Date.now()}`)]);
    setProductOptsByKey({});
    setOrder(null);
    setSheet(null);
    setWorksheet(null);
    setWeighDrafts({});
    setControlNote("");
    setInvoice(null);
    setError(null);
    setBusy(null);
    refreshCustomers("");
    void fetchIntakeSettings().then((res) => {
      if (res.ok) setSettings(res.data);
    });
    void fetchWarehouses().then((res) => {
      if (res.ok) {
        setWarehouses(res.items ?? []);
        if (!res.items?.length) return;
        setWarehouseId((prev) => prev ?? res.items[0]!.id);
      }
    });
    void fetchSalesDrivers().then((res) => {
      if (res.ok) setDrivers(res.items);
    });
  }, [open, refreshCustomers]);

  useEffect(() => {
    if (!open) return;
    const qCust = customerLabel.trim();
    const t = window.setTimeout(() => refreshCustomers(qCust), 150);
    return () => window.clearTimeout(t);
  }, [customerLabel, open, refreshCustomers]);

  function searchProductForLine(lineKey: string, text: string) {
    const seq = (productReqSeq.current[lineKey] ?? 0) + 1;
    productReqSeq.current[lineKey] = seq;
    setProductLoadingKey(lineKey);
    void searchProducts(text).then((res) => {
      if (productReqSeq.current[lineKey] !== seq) return;
      setProductLoadingKey((k) => (k === lineKey ? null : k));
      if (!res.ok) {
        setProductOptsByKey((m) => ({ ...m, [lineKey]: [] }));
        return;
      }
      setProductOptsByKey((m) => ({
        ...m,
        [lineKey]: res.items.map((p) => ({
          id: p.id,
          label: `${p.sku} — ${p.name}`,
          hint: p.status,
        })),
      }));
    });
  }

  function patchLine(key: string, patch: Partial<LineDraft>) {
    setLines((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    );
  }

  async function submitOrder() {
    if (!customerId) {
      setError("Sélectionnez un client.");
      return;
    }
    if (!warehouseId) {
      setError("Entrepôt requis.");
      return;
    }
    if (settings?.requireRequestedDate && !requestedDate) {
      setError("Date demandée requise (paramètre société).");
      return;
    }
    const payload: {
      productId: string;
      qty: number;
      unitPrice: number;
      discountPct?: number;
    }[] = [];
    for (const line of lines) {
      if (!line.productId) {
        setError("Chaque ligne doit avoir un produit sélectionné.");
        return;
      }
      const qty = Number(line.qty.replace(",", "."));
      const unitPrice = Number(line.unitPrice.replace(",", "."));
      const discountPct = Number(line.discountPct.replace(",", ".") || "0");
      if (!Number.isFinite(qty) || qty <= 0) {
        setError("Quantité invalide sur une ligne.");
        return;
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        setError("Prix invalide sur une ligne.");
        return;
      }
      if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
        setError("Remise % invalide (0–100) sur une ligne.");
        return;
      }
      payload.push({
        productId: line.productId,
        qty,
        unitPrice,
        discountPct: discountPct || undefined,
      });
    }
    if (payload.length === 0) {
      setError("Ajoutez au moins une ligne article.");
      return;
    }

    setBusy("order");
    setError(null);
    const res = await createSalesOrder({
      customerId,
      warehouseId,
      requestedDate: requestedDate || todayIsoDate(),
      preferredDriverId: driverId ?? undefined,
      notes: notes.trim() || undefined,
      lines: payload,
      confirmAfter: true,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setOrder(res.data);
    setStep(1);
    void refreshCycleData(res.data.id);
  }

  async function refreshCycleData(orderId: string) {
    const [sheetRes, wsRes, invRes] = await Promise.all([
      fetchPreparationSheet(),
      fetchWorksheets(),
      fetchInvoices(),
    ]);
    if (sheetRes.ok) setSheet(sheetRes.data);
    if (wsRes.ok) {
      setWorksheet(
        wsRes.data.items.find((w) => w.orderId === orderId) ?? null,
      );
    }
    if (invRes.ok) {
      const linked = invRes.data.items.filter(
        (i) => i.salesOrderId === orderId,
      );
      setInvoice(
        linked.find((i) => i.status === "DRAFT") ?? linked[0] ?? null,
      );
    }
  }

  async function refreshSheet() {
    setBusy("sheet");
    const res = await fetchPreparationSheet();
    setBusy(null);
    if (res.ok) setSheet(res.data);
  }

  async function ensureWorksheet(prepare: boolean) {
    if (!order) return;
    setBusy("worksheet");
    setError(null);
    try {
      let ws = worksheet;
      if (!ws) {
        const created = await createWorksheet({
          orderId: order.id,
          notes: `Cycle commandes — ${order.number}`,
          lines: order.lines.map((l) => ({
            productId: l.productId,
            requestedQty: Number(l.qty),
          })),
        });
        if (!created.ok) {
          setError(created.message);
          return;
        }
        ws = created.data;
        setWorksheet(ws);
      }
      if (prepare && ws.status === "DRAFT") {
        const prepared = await prepareWorksheet(
          ws.id,
          ws.lines.map((l) => ({
            id: l.id,
            qty: Number(l.requestedQty),
          })),
        );
        if (!prepared.ok) {
          setError(prepared.message);
          return;
        }
        ws = prepared.data;
        setWorksheet(ws);
      }
      setWeighDrafts(
        Object.fromEntries(
          ws.lines.map((l) => [
            l.id,
            l.weighedQty ?? l.preparedQty ?? l.requestedQty,
          ]),
        ),
      );
      if (!prepare) setStep(2);
    } finally {
      setBusy(null);
    }
  }

  async function submitWeigh() {
    if (!worksheet) return;
    setBusy("weigh");
    setError(null);
    const res = await weighWorksheet(
      worksheet.id,
      worksheet.lines.map((l) => ({
        id: l.id,
        qty: l.weighAtInvoicing
          ? Number((weighDrafts[l.id] ?? l.requestedQty).replace(",", "."))
          : Number(l.preparedQty ?? l.requestedQty),
      })),
    );
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setWorksheet(res.data);
    setStep(3);
  }

  async function submitControl(result: "PASS" | "FAIL") {
    if (!worksheet) return;
    setBusy("control");
    setError(null);
    const res = await controlWorksheet(worksheet.id, {
      result,
      note: controlNote.trim() || undefined,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setWorksheet(res.data);
    if (result === "PASS") setStep(4);
  }

  async function submitIssue() {
    if (!order) return;
    setBusy("issue");
    setError(null);
    if (invoice && invoice.status === "DRAFT") {
      const res = await issueInvoice(invoice.id);
      setBusy(null);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setInvoice(res.data);
      setDone(true);
      return;
    }
    const res = await createInvoice({
      customerId: order.customerId,
      salesOrderId: order.id,
      label: `Facture ${order.number}`,
      currency: order.currency,
      issue: true,
      lines: order.lines.map((l) => {
        const qty = Number(l.qty);
        const netUnit = qty > 0 ? Number(l.lineTotal) / qty : Number(l.unitPrice);
        return {
          description: l.productName ?? l.productSku ?? "Article",
          qty,
          unitPriceHt: Number(netUnit.toFixed(3)),
          productId: l.productId,
        };
      }),
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setInvoice(res.data);
    setDone(true);
  }

  const stepper = (
    <AWorkflowStepper
      steps={WIZARD_STEPS.map((s, i) => ({
        id: s.id,
        label: s.label,
        done: done || i < step,
        current: !done && i === step,
      }))}
    />
  );

  return (
    <ADialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cycle de prises de commandes"
      description="Commande, feuille de préparation, pesée, contrôle et facturation — guidés pas à pas."
      size="lg"
      className="w-[min(100%-2rem,54rem)]"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-[length:var(--a-text-sm)] text-a-fg-muted">
            {order ? (
              <span>
                Commande{" "}
                <a
                  className="a-mono text-a-accent hover:underline"
                  href={`/sales/${order.id}`}
                >
                  {order.number}
                </a>{" "}
                · {order.customerName}
              </span>
            ) : (
              <span>Nouvelle commande</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {step > 0 && !done ? (
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy != null}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                Retour
              </AButton>
            ) : null}
            {step === 0 ? (
              <AButton
                type="button"
                size="sm"
                disabled={busy != null}
                onClick={() => void submitOrder()}
              >
                {busy === "order" ? "…" : "Enregistrer et confirmer"}
              </AButton>
            ) : null}
            {step === 1 ? (
              <AButton
                type="button"
                size="sm"
                disabled={busy != null}
                onClick={() => setStep(2)}
              >
                Continuer <ArrowRight className="size-4" aria-hidden />
              </AButton>
            ) : null}
            {step === 2 && worksheet?.status !== "WEIGHED" ? (
              <AButton
                type="button"
                size="sm"
                variant="outline"
                disabled={busy != null}
                onClick={() => void ensureWorksheet(true)}
              >
                {busy === "worksheet" ? "…" : "Peser maintenant"}
              </AButton>
            ) : null}
            {step === 2 ? (
              <AButton
                type="button"
                size="sm"
                disabled={busy != null}
                onClick={() =>
                  worksheet?.status === "WEIGHED"
                    ? setStep(3)
                    : void ensureWorksheet(false)
                }
              >
                {worksheet?.status === "WEIGHED"
                  ? "Continuer"
                  : "Déléguer au préparateur"}
                <ArrowRight className="size-4" aria-hidden />
              </AButton>
            ) : null}
            {step === 3 && worksheet?.status !== "WEIGHED" ? (
              <AButton
                type="button"
                size="sm"
                disabled={busy != null}
                onClick={() => setStep(4)}
              >
                Continuer <ArrowRight className="size-4" aria-hidden />
              </AButton>
            ) : null}
            {step === 4 && !done ? (
              invoice && invoice.status === "DRAFT" ? (
                <AButton
                  type="button"
                  size="sm"
                  disabled={busy != null}
                  onClick={() => void submitIssue()}
                >
                  {busy === "issue" ? "…" : "Émettre la facture"}
                </AButton>
              ) : invoice && invoice.status === "ISSUED" ? (
                <AButton
                  type="button"
                  size="sm"
                  disabled={busy != null}
                  onClick={() => setDone(true)}
                >
                  Terminer <Check className="size-4" aria-hidden />
                </AButton>
              ) : (
                <AButton
                  type="button"
                  size="sm"
                  disabled={busy != null}
                  onClick={() => void submitIssue()}
                >
                  {busy === "issue" ? "…" : "Créer et émettre la facture"}
                </AButton>
              )
            ) : null}
            {done ? (
              <AButton
                type="button"
                size="sm"
                onClick={() => onOpenChange(false)}
              >
                Fermer
              </AButton>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {stepper}
        {error ? (
          <p className="rounded-[var(--a-radius-sm)] bg-a-danger/10 px-3 py-2 text-[12px] text-a-danger">
            {error}
          </p>
        ) : null}

        {done ? (
          <WizardDone order={order} worksheet={worksheet} invoice={invoice} />
        ) : step === 0 ? (
          <OrderStepForm
            customerLabel={customerLabel}
            customerId={customerId}
            customerOpts={customerOpts}
            customerLoading={customerLoading}
            onCustomerText={(text) => {
              setCustomerLabel(text);
              setCustomerId(null);
            }}
            onCustomerSelect={(opt) => {
              setCustomerId(opt.id);
              setCustomerLabel(opt.label);
              void fetchCustomer(opt.id).then((detail) => {
                if (!detail.ok) return;
                const d = detail.data;
                setDriverId(
                  d.habitualDriverId ??
                    drivers.find((dr) => dr.deliveryZoneId === d.zoneId)?.id ??
                    null,
                );
              });
            }}
            onCustomerOpen={() => refreshCustomers(customerLabel.trim())}
            warehouses={warehouses}
            warehouseId={warehouseId}
            onWarehouse={(id) => setWarehouseId(id)}
            requestedDate={requestedDate}
            onRequestedDate={setRequestedDate}
            drivers={drivers}
            driverId={driverId}
            onDriver={setDriverId}
            notes={notes}
            onNotes={setNotes}
            lines={lines}
            onAddLine={() =>
              setLines((prev) => [...prev, newLine(`l${Date.now()}`)])
            }
            onRemoveLine={(key) =>
              setLines((prev) =>
                prev.length > 1 ? prev.filter((l) => l.key !== key) : prev,
              )
            }
            onPatchLine={patchLine}
            onProductText={(key, text) => {
              patchLine(key, { productLabel: text, productId: null });
              searchProductForLine(key, text);
            }}
            onProductSelect={(key, opt) => {
              patchLine(key, {
                productId: opt.id,
                productLabel: opt.label,
              });
              if (customerId) {
                void suggestCustomerPrice(customerId, opt.id).then((res) => {
                  if (!res.ok || !res.data.unitPrice) return;
                  patchLine(key, { unitPrice: res.data.unitPrice });
                });
              }
            }}
            onProductOpen={(key, text) => searchProductForLine(key, text)}
            productOptsByKey={productOptsByKey}
            productLoadingKey={productLoadingKey}
          />
        ) : step === 1 ? (
          <PreparationStep sheet={sheet} orderId={order?.id ?? null} busy={busy} onRefresh={() => void refreshSheet()} />
        ) : step === 2 ? (
          <WeighStep
            worksheet={worksheet}
            weighDrafts={weighDrafts}
            onWeighDraft={(lineId, value) =>
              setWeighDrafts((prev) => ({ ...prev, [lineId]: value }))
            }
            busy={busy}
            onSubmit={() => void submitWeigh()}
          />
        ) : step === 3 ? (
          <ControlStep
            worksheet={worksheet}
            controlNote={controlNote}
            onControlNote={setControlNote}
            busy={busy}
            onSubmit={(result) => void submitControl(result)}
          />
        ) : (
          <InvoiceStep order={order} invoice={invoice} />
        )}
      </div>
    </ADialog>
  );
}

function OrderStepForm(props: {
  customerLabel: string;
  customerId: string | null;
  customerOpts: { id: string; label: string; hint?: string }[];
  customerLoading: boolean;
  onCustomerText: (text: string) => void;
  onCustomerSelect: (opt: { id: string; label: string }) => void;
  onCustomerOpen: () => void;
  warehouses: { id: string; code: string; name: string }[];
  warehouseId: string | null;
  onWarehouse: (id: string) => void;
  requestedDate: string;
  onRequestedDate: (value: string) => void;
  drivers: { id: string; displayName: string }[];
  driverId: string | null;
  onDriver: (id: string | null) => void;
  notes: string;
  onNotes: (value: string) => void;
  lines: LineDraft[];
  onAddLine: () => void;
  onRemoveLine: (key: string) => void;
  onPatchLine: (key: string, patch: Partial<LineDraft>) => void;
  onProductText: (key: string, text: string) => void;
  onProductSelect: (key: string, opt: { id: string; label: string }) => void;
  onProductOpen: (key: string, text: string) => void;
  productOptsByKey: Record<string, { id: string; label: string; hint?: string }[]>;
  productLoadingKey: string | null;
}) {
  return (
    <div className="space-y-4">
      <AFormSection title="Client & livraison">
        <ACombobox
          label="Client (surnom, code ou raison sociale)"
          valueId={props.customerId}
          displayValue={props.customerLabel}
          onDisplayChange={props.onCustomerText}
          onSelect={props.onCustomerSelect}
          onOpen={props.onCustomerOpen}
          options={props.customerOpts}
          loading={props.customerLoading}
          placeholder="Ex. Atlas, C-001…"
          emptyText="Aucun client — affinez la saisie"
        />
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="a-field-label">Entrepôt</label>
            <select
              className="a-underlay h-9 w-full rounded-[var(--a-radius-sm)] bg-transparent px-2 text-[length:var(--a-text-sm)]"
              value={props.warehouseId ?? ""}
              onChange={(e) => props.onWarehouse(e.target.value)}
            >
              {props.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="a-field-label">Date demandée</label>
            <AInput
              type="date"
              value={props.requestedDate}
              onChange={(e) => props.onRequestedDate(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="a-field-label">Livreur</label>
            <select
              className="a-underlay h-9 w-full rounded-[var(--a-radius-sm)] bg-transparent px-2 text-[length:var(--a-text-sm)]"
              value={props.driverId ?? ""}
              onChange={(e) => props.onDriver(e.target.value || null)}
            >
              <option value="">—</option>
              {props.drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.displayName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </AFormSection>

      <AFormSection title="Lignes">
        {props.lines.map((line, idx) => (
          <div
            key={line.key}
            className="space-y-2 rounded-[var(--a-radius-sm)] bg-a-surface-3/60 p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                Ligne {idx + 1}
              </span>
              {props.lines.length > 1 ? (
                <AButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => props.onRemoveLine(line.key)}
                >
                  Retirer
                </AButton>
              ) : null}
            </div>
            <ACombobox
              label="Produit"
              valueId={line.productId}
              displayValue={line.productLabel}
              onDisplayChange={(text) => props.onProductText(line.key, text)}
              onSelect={(opt) => props.onProductSelect(line.key, opt)}
              onOpen={() => props.onProductOpen(line.key, line.productLabel)}
              options={props.productOptsByKey[line.key] ?? []}
              loading={props.productLoadingKey === line.key}
              placeholder="SKU ou nom…"
              emptyText="Aucun produit — activez un article dans Catalogue"
            />
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="a-field-label">Qté</label>
                <AInput
                  value={line.qty}
                  onChange={(e) => props.onPatchLine(line.key, { qty: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <label className="a-field-label">Prix u.</label>
                <AInput
                  value={line.unitPrice}
                  onChange={(e) =>
                    props.onPatchLine(line.key, { unitPrice: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="a-field-label">Remise %</label>
                <AInput
                  value={line.discountPct}
                  onChange={(e) =>
                    props.onPatchLine(line.key, { discountPct: e.target.value })
                  }
                />
              </div>
            </div>
            <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
              Net ligne :{" "}
              {lineNetTotal(line.qty, line.unitPrice, line.discountPct).toFixed(3)}
            </p>
          </div>
        ))}
        <AButton
          type="button"
          size="sm"
          variant="outline"
          onClick={props.onAddLine}
        >
          Ajouter une ligne
        </AButton>
      </AFormSection>

      <AFormSection title="Notes">
        <AInput
          value={props.notes}
          placeholder="Instructions de préparation…"
          onChange={(e) => props.onNotes(e.target.value)}
        />
      </AFormSection>
    </div>
  );
}

/** D336/D337 — export CSV d'une livraison (livreur), quantités sans prix. */
type DriverCsvRow = {
  livreur: string;
  client: string;
  commande: string;
  sku: string;
  produit: string;
  udm: string;
  quantite: string;
};

function downloadDriverCsv(d: SheetDriver, date: string): void {
  const rows: DriverCsvRow[] = d.orders.flatMap((o) =>
    o.lines.map((l) => ({
      livreur: d.driverLabel,
      client: o.customerName ?? o.customerCode ?? "",
      commande: o.number,
      sku: l.sku ?? "",
      produit: l.name ?? "",
      udm: l.uom ?? "",
      quantite: l.qty,
    })),
  );
  if (rows.length === 0) return;
  const esc = (v: string) =>
    /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const headers = Object.keys(rows[0]) as Array<keyof DriverCsvRow>;
  const lines = [
    headers.join(";"),
    ...rows.map((r) => headers.map((h) => esc(String(r[h]))).join(";")),
  ];
  const blob = new Blob([`\ufeff${lines.join("\r\n")}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `livraison-${d.driverLabel}-${date}.csv`.replace(/\s+/g, "-");
  a.click();
  URL.revokeObjectURL(url);
}

/** D336/D337 — récap texte d'une livraison pour WhatsApp / email. */
function driverRecapText(d: SheetDriver, date: string): string {
  const clients = d.clients
    .map((c) => c.customerName ?? c.customerCode ?? "Client")
    .join(", ");
  const goods = productTotals(d.orders)
    .map((p) => `- ${p.label} : ${formatQty(p.total)}${p.uom ? ` ${p.uom}` : ""}`)
    .join("\n");
  return `Feuille de préparation — Livreur ${d.driverLabel} — ${date}\n\nClients : ${clients}\n\nMarchandises à préparer :\n${goods}`;
}

function PreparationStep(props: {
  sheet: SalesPreparationSheet | null;
  orderId: string | null;
  busy: string | null;
  onRefresh: () => void;
}) {
  const [printError, setPrintError] = useState<string | null>(null);
  const [copiedDriver, setCopiedDriver] = useState<string | null>(null);
  const hasOrders =
    props.sheet?.drivers.some((d) => d.orders.length > 0) ?? false;
  const date = props.sheet?.date ?? todayIsoDate();

  function printDriver(d: SheetDriver) {
    setPrintError(
      openDriverPrint(d, date)
        ? null
        : "Pop-up bloquée — autorisez les fenêtres pour imprimer.",
    );
  }

  function copyPortalLink(d: SheetDriver) {
    const link = `${window.location.origin}/employee-portal`;
    const done = () => {
      setCopiedDriver(d.driverLabel);
      window.setTimeout(() => setCopiedDriver(null), 1500);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(done, () => undefined);
    } else {
      done();
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Feuille cumulative par livreur — quantités à préparer, sans prix.
        </p>
        <div className="flex items-center gap-2">
          <AButton
            type="button"
            size="sm"
            variant="ghost"
            disabled={props.busy != null}
            onClick={props.onRefresh}
          >
            <RefreshCw className="size-4" aria-hidden /> Rafraîchir
          </AButton>
          <AButton
            type="button"
            size="sm"
            variant="outline"
            disabled={!props.sheet || !hasOrders}
            onClick={() => {
              if (!props.sheet) return;
              setPrintError(
                openPreparationPrint(props.sheet)
                  ? null
                  : "Pop-up bloquée — autorisez les fenêtres pour imprimer.",
              );
            }}
          >
            <Printer className="size-4" aria-hidden /> Tout imprimer
          </AButton>
          <a
            className="a-action-quiet inline-flex items-center gap-1.5 rounded-[var(--a-radius-sm)] px-2 py-1 text-[length:var(--a-text-sm)] text-a-fg-muted hover:text-a-fg"
            href="/delivery/preparation"
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink className="size-4" aria-hidden /> Écran complet
          </a>
        </div>
      </div>
      {printError ? (
        <p className="rounded-[var(--a-radius-sm)] bg-a-danger/10 px-3 py-2 text-[12px] text-a-danger">
          {printError}
        </p>
      ) : null}
      {props.sheet ? (
        <>
          {props.sheet.drivers.map((d) => {
            const mine = props.orderId
              ? d.orders.some((o) => o.orderId === props.orderId)
              : false;
            const hasLines = d.orders.length > 0;
            const sendItems = [
              {
                id: "whatsapp",
                label: "Envoyer par WhatsApp",
                onSelect: () => {
                  window.open(
                    `https://wa.me/?text=${encodeURIComponent(
                      driverRecapText(d, date),
                    )}`,
                    "_blank",
                    "noopener,noreferrer",
                  );
                },
              },
              {
                id: "email",
                label: "Envoyer par email",
                onSelect: () => {
                  const text = driverRecapText(d, date);
                  window.location.href = `mailto:?subject=${encodeURIComponent(
                    `Feuille de préparation — ${d.driverLabel} — ${date}`,
                  )}&body=${encodeURIComponent(text)}`;
                },
              },
              {
                id: "portal",
                label:
                  copiedDriver === d.driverLabel
                    ? "Lien copié"
                    : "Lien portail livreur",
                onSelect: () => copyPortalLink(d),
              },
            ];
            return (
              <div
                key={d.driverId ?? d.driverLabel}
                className={cn(
                  "space-y-2 rounded-[var(--a-radius-sm)] bg-a-surface-3/60 p-3",
                  mine && "ring-1 ring-a-accent/60",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {d.driverLabel}
                    {mine ? (
                      <span className="ml-2 text-[length:var(--a-text-xs)] text-a-accent">
                        cette commande
                      </span>
                    ) : null}
                  </span>
                  <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {qtyByUomLabel(d.totals)}
                  </span>
                </div>
                {hasLines ? (
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <AButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => printDriver(d)}
                    >
                      <Printer className="size-4" aria-hidden /> Imprimer
                    </AButton>
                    <AButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => downloadDriverCsv(d, date)}
                    >
                      <Download className="size-4" aria-hidden /> Exporter
                    </AButton>
                    <AOverflowMenu label="Envoyer" items={sendItems} />
                  </div>
                ) : null}
                {d.clients.map((c) => (
                  <div
                    key={c.customerId}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-[color:var(--a-border-subtle)] pt-2 text-[length:var(--a-text-sm)]"
                  >
                    <span className="min-w-0">
                      {c.customerName}
                      <span className="ml-2 text-a-fg-subtle">
                        {c.orderIds.length} cmd · {qtyByUomLabel(c.totals)}
                      </span>
                    </span>
                  </div>
                ))}
                <div className="border-t border-[color:var(--a-border-subtle)] pt-2">
                  <span className="text-[length:var(--a-text-xs)] font-medium text-a-fg-muted">
                    Marchandises :
                  </span>{" "}
                  <span className="a-mono text-[length:var(--a-text-xs)]">
                    {productTotals(d.orders)
                      .map(
                        (p) =>
                          `${p.label} ${formatQty(p.total)}${p.uom ? ` ${p.uom}` : ""}`,
                      )
                      .join(" · ") || "—"}
                  </span>
                </div>
              </div>
            );
          })}
          <div className="flex items-center justify-between rounded-[var(--a-radius-sm)] bg-a-surface-3/80 px-3 py-2 text-[length:var(--a-text-sm)]">
            <span className="font-medium">Total général (quantités)</span>
            <span className="a-mono">{qtyByUomLabel(props.sheet.totals)}</span>
          </div>
        </>
      ) : (
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Chargement de la feuille…
        </p>
      )}
    </div>
  );
}

function WeighStep(props: {
  worksheet: Worksheet | null;
  weighDrafts: Record<string, string>;
  onWeighDraft: (lineId: string, value: string) => void;
  busy: string | null;
  onSubmit: () => void;
}) {
  const ws = props.worksheet;
  return (
    <div className="space-y-3">
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        Pesée par le préparateur — saisissez le poids réel par ligne, ou
        déléguez la pesée (feuille laissée au préparateur).
      </p>
      {ws ? (
        <>
          <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
            Feuille {ws.number} · statut {ws.status}
          </p>
          {ws.status === "WEIGHED" || ws.status === "CONTROLLED" ? (
            <div className="space-y-2">
              {ws.lines.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-[var(--a-radius-sm)] bg-a-surface-3/60 px-3 py-2 text-[length:var(--a-text-sm)]"
                >
                  <span className="min-w-0 truncate">
                    {l.productSku ?? l.productId.slice(0, 8)} —{" "}
                    {l.productName ?? "Article"}
                  </span>
                  <span className="a-mono">
                    {l.weighedQty} {l.unit}
                  </span>
                </div>
              ))}
              <p className="text-[length:var(--a-text-sm)] text-a-success">
                Pesée déjà enregistrée.
              </p>
            </div>
          ) : ws.status === "PREPARED" ? (
            <div className="space-y-2">
              {ws.lines.map((l) => (
                <div
                  key={l.id}
                  className="grid grid-cols-[1fr_8rem] items-center gap-2 rounded-[var(--a-radius-sm)] bg-a-surface-3/60 p-3"
                >
                  <span className="min-w-0 truncate text-[length:var(--a-text-sm)]">
                    {l.productSku ?? l.productId.slice(0, 8)} —{" "}
                    {l.productName ?? "Article"}
                    <span className="ml-2 a-mono text-a-fg-subtle">
                      préparé {l.preparedQty} {l.unit}
                    </span>
                  </span>
                  {l.weighAtInvoicing ? (
                    <div className="space-y-1">
                      <label className="a-field-label">Pesé ({l.unit})</label>
                      <AInput
                        value={props.weighDrafts[l.id] ?? ""}
                        onChange={(e) => props.onWeighDraft(l.id, e.target.value)}
                      />
                    </div>
                  ) : (
                    <span className="text-right text-[length:var(--a-text-xs)] text-a-fg-muted">
                      vente à l&apos;unité — non pesé
                    </span>
                  )}
                </div>
              ))}
              <AButton
                type="button"
                size="sm"
                disabled={props.busy != null}
                onClick={props.onSubmit}
              >
                {props.busy === "weigh" ? "…" : "Enregistrer la pesée"}
              </AButton>
            </div>
          ) : (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Feuille en statut {ws.status} — « Peser maintenant » prépare puis
              ouvre la saisie des poids.
            </p>
          )}
        </>
      ) : (
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Aucune feuille de pesée liée — « Peser maintenant » en crée une depuis
          la commande.
        </p>
      )}
    </div>
  );
}

function ControlStep(props: {
  worksheet: Worksheet | null;
  controlNote: string;
  onControlNote: (value: string) => void;
  busy: string | null;
  onSubmit: (result: "PASS" | "FAIL") => void;
}) {
  const ws = props.worksheet;
  if (!ws || ws.status !== "WEIGHED") {
    return (
      <div className="space-y-2">
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Le contrôle qualité intervient après la pesée. La feuille sera
          contrôlée depuis la page Production (feuilles de pesée).
        </p>
        <a
          className="a-action-quiet inline-flex items-center gap-1.5 rounded-[var(--a-radius-sm)] px-2 py-1 text-[length:var(--a-text-sm)] text-a-accent hover:underline"
          href="/production/worksheets"
          target="_blank"
          rel="noreferrer"
        >
          Ouvrir les feuilles de pesée
        </a>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        Contrôle de la feuille {ws.number} — validez ou signalez un écart.
      </p>
      <div className="space-y-1">
        <label className="a-field-label">Note d&apos;écart (optionnelle)</label>
        <AInput
          value={props.controlNote}
          placeholder="Ex. écart de poids sur ligne 2…"
          onChange={(e) => props.onControlNote(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <AButton
          type="button"
          size="sm"
          disabled={props.busy != null}
          onClick={() => props.onSubmit("PASS")}
        >
          <Check className="size-4" aria-hidden /> Contrôle conforme
        </AButton>
        <AButton
          type="button"
          size="sm"
          variant="danger"
          disabled={props.busy != null}
          onClick={() => props.onSubmit("FAIL")}
        >
          Signaler un écart
        </AButton>
      </div>
    </div>
  );
}

function InvoiceStep(props: {
  order: SalesOrder | null;
  invoice: FinInvoice | null;
}) {
  const inv = props.invoice;
  if (!inv) {
    return (
      <div className="space-y-2">
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Aucune facture liée — émettez-la maintenant, ou laissez le flux BL la
          créer à la livraison confirmée.
        </p>
        <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
          La facture émise se fige ; toute correction passe par un avoir.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-sm)] bg-a-surface-3/60 px-3 py-2">
        <span className="font-medium">
          {inv.number}
          <span className="ml-2 text-a-fg-muted">({inv.status})</span>
        </span>
        <a
          className="a-mono text-a-accent hover:underline"
          href="/finance/invoices"
          target="_blank"
          rel="noreferrer"
        >
          Ouvrir
        </a>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-[length:var(--a-text-sm)]">
        <div className="rounded-[var(--a-radius-sm)] bg-a-surface-3/60 px-3 py-2">
          <dt className="text-a-fg-muted">HT</dt>
          <dd className="a-mono">{inv.amountHt}</dd>
        </div>
        <div className="rounded-[var(--a-radius-sm)] bg-a-surface-3/60 px-3 py-2">
          <dt className="text-a-fg-muted">TVA</dt>
          <dd className="a-mono">{inv.amountTax}</dd>
        </div>
        <div className="rounded-[var(--a-radius-sm)] bg-a-surface-3/60 px-3 py-2">
          <dt className="text-a-fg-muted">TTC</dt>
          <dd className="a-mono">{inv.amountTotal}</dd>
        </div>
      </dl>
      {inv.status === "ISSUED" ? (
        <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
          Facture émise — figée, toute correction passe par un avoir.
        </p>
      ) : null}
    </div>
  );
}

function WizardDone(props: {
  order: SalesOrder | null;
  worksheet: Worksheet | null;
  invoice: FinInvoice | null;
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center">
      <CheckCircle2
        className="size-10 text-a-success"
        strokeWidth={1.5}
        aria-hidden
      />
      <p className="text-[length:var(--a-text-lg)] font-medium">
        Cycle terminé
      </p>
      <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
        {props.order ? (
          <>
            Commande{" "}
            <a
              className="a-mono text-a-accent hover:underline"
              href={`/sales/${props.order.id}`}
            >
              {props.order.number}
            </a>
          </>
        ) : null}
        {props.invoice ? (
          <>
            {" "}· facture{" "}
            <Link
              className="a-mono text-a-accent hover:underline"
              href="/finance/invoices"
            >
              {props.invoice.number}
            </Link>{" "}
            ({props.invoice.status})
          </>
        ) : null}
        {props.worksheet ? (
          <>
            {" "}· feuille de pesée {props.worksheet.number} (
            {props.worksheet.status})
          </>
        ) : null}
      </p>
      <p className="max-w-md text-[length:var(--a-text-xs)] text-a-fg-subtle">
        Documents modifiables jusqu&apos;à la livraison confirmée — la facture
        émise se fige et toute correction passe par un avoir.
      </p>
    </div>
  );
}
