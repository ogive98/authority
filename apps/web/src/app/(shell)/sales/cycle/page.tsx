"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import {
  ArrowRight,
  Download,
  ExternalLink,
  MoreHorizontal,
  Printer,
  RefreshCw,
  Sigma,
} from "lucide-react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  APageBody,
  AScreenHeader,
  ASkeleton,
  erpListDescription,
} from "@/components/a";
import {
  DocumentContextMenu,
  DocumentTotalsDialog,
  useDocumentContextMenu,
  type DocumentMenuAction,
  type DocumentTotals,
  type DocumentTotalsSection,
} from "@/components/document-context-menu";
import { openPreparationPrint } from "@/components/sales/order-cycle-wizard";
import { downloadCsv } from "@/lib/analytics-format";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlNumber } from "@/lib/i18n/format";
import { fetchInvoices, type FinInvoice } from "@/lib/finance";
import { fetchWorksheets, type Worksheet } from "@/lib/production";
import {
  fetchPreparationSheet,
  fetchSalesOrders,
  type SalesOrder,
  type SalesPreparationSheet,
} from "@/lib/sales";
import { cn } from "@/lib/utils";

type CycleLoad =
  | { kind: "loading" }
  | {
      kind: "ok";
      orders: SalesOrder[];
      sheet: SalesPreparationSheet;
      worksheets: Worksheet[];
      invoices: FinInvoice[];
    }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type StepId = "order" | "sheet" | "control" | "invoice";
type StepTone = "done" | "active" | "alert" | "idle";

const STEPS: Array<{
  id: StepId;
  title: string;
  hint: string;
  route: string;
}> = [
  {
    id: "order",
    title: "Commande",
    hint: "Commandes validées du jour",
    route: "/sales",
  },
  {
    id: "sheet",
    title: "Feuille livreur",
    hint: "Feuilles de comptage par livreur",
    route: "/delivery/preparation",
  },
  {
    id: "control",
    title: "Contrôle marchandises",
    hint: "Pesée et contrôle des feuilles",
    route: "/production/worksheets",
  },
  {
    id: "invoice",
    title: "Facturation",
    hint: "Factures liées aux commandes",
    route: "/finance/invoices",
  },
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function money(value: number, currency: string, locale: string): string {
  return `${formatIntlNumber(Number(value), locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} ${currency}`;
}

function sumByCurrency(
  items: Array<{ amountTotal: string; currency: string }>,
  locale: string,
): string {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(
      item.currency,
      (map.get(item.currency) ?? 0) + (Number(item.amountTotal) || 0),
    );
  }
  const parts = [...map.entries()].map(([currency, total]) =>
    money(total, currency, locale),
  );
  return parts.length > 0 ? parts.join(" + ") : "—";
}

function ratio(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, part / total));
}

const TONE_LABEL: Record<StepTone, string> = {
  done: "Terminé",
  active: "En cours",
  alert: "Écart",
  idle: "Aucune donnée",
};

const TONE_TEXT: Record<StepTone, string> = {
  done: "text-a-success",
  active: "text-a-accent",
  alert: "text-a-danger",
  idle: "text-a-fg-subtle",
};

const TONE_BAR: Record<StepTone, string> = {
  done: "bg-a-success",
  active: "bg-a-accent",
  alert: "bg-a-danger",
  idle: "bg-a-border",
};

/** Illustrations SVG maison — trait fin, accents du thème, aucune image externe. */
function OrderGlyph() {
  return (
    <svg viewBox="0 0 72 72" className="h-16 w-16" aria-hidden role="img">
      <rect
        x="16"
        y="10"
        width="40"
        height="52"
        rx="5"
        fill="var(--a-accent)"
        opacity=".1"
        stroke="currentColor"
        strokeWidth="2"
      />
      <rect
        x="26"
        y="6"
        width="20"
        height="9"
        rx="3"
        fill="var(--a-surface-2)"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M25 27h22M25 35h22M25 43h14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M40 51l5 5 9-10"
        fill="none"
        stroke="var(--a-success)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SheetGlyph() {
  return (
    <svg viewBox="0 0 72 72" className="h-16 w-16" aria-hidden role="img">
      <rect
        x="10"
        y="14"
        width="30"
        height="44"
        rx="4"
        fill="var(--a-accent)"
        opacity=".1"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M17 25h16M17 32h16M17 39h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M40 34h10v18H40zM50 38h7l5 6v8h-12z"
        fill="var(--a-accent)"
        opacity=".12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle
        cx="46"
        cy="53"
        r="3.5"
        fill="var(--a-surface-2)"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle
        cx="57"
        cy="53"
        r="3.5"
        fill="var(--a-surface-2)"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

function ScaleGlyph() {
  return (
    <svg viewBox="0 0 72 72" className="h-16 w-16" aria-hidden role="img">
      <path
        d="M36 12v46M24 58h24"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M36 20L18 26M36 20l18 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M12 36a6 6 0 0012 0zM48 36a6 6 0 0012 0z"
        fill="var(--a-accent)"
        opacity=".14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle
        cx="36"
        cy="12"
        r="3"
        fill="var(--a-accent)"
        opacity=".5"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M29 47l4 4 9-10"
        fill="none"
        stroke="var(--a-success)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function InvoiceGlyph() {
  return (
    <svg viewBox="0 0 72 72" className="h-16 w-16" aria-hidden role="img">
      <path
        d="M18 8h30l8 8v48l-7-4-7 4-7-4-7 4-10-5z"
        fill="var(--a-accent)"
        opacity=".1"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M47 8v9h9"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M26 28h18M26 36h18M26 44h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <text
        x="45"
        y="55"
        fontSize="13"
        fontWeight="700"
        fill="var(--a-accent)"
        textAnchor="middle"
      >
        TND
      </text>
    </svg>
  );
}

const GLYPHS: Record<StepId, () => ReactElement> = {
  order: OrderGlyph,
  sheet: SheetGlyph,
  control: ScaleGlyph,
  invoice: InvoiceGlyph,
};

export default function SalesCyclePage() {
  const locale = useIntlLocale();
  const router = useRouter();
  const menu = useDocumentContextMenu();
  const [day, setDay] = useState(todayIso());
  const [state, setState] = useState<CycleLoad>({ kind: "loading" });
  const [totals, setTotals] = useState<DocumentTotals | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);

  const load = useCallback(async (date: string, silent = false) => {
    if (!silent) setState({ kind: "loading" });
    const [ordersRes, sheetRes, wsRes, invRes] = await Promise.all([
      fetchSalesOrders({ date }),
      fetchPreparationSheet(date),
      fetchWorksheets(),
      fetchInvoices(),
    ]);
    const failed = [ordersRes, sheetRes, wsRes, invRes].find((r) => !r.ok);
    if (failed && !failed.ok) {
      setState(
        failed.status === 403
          ? { kind: "forbidden", message: failed.message }
          : { kind: "error", message: failed.message },
      );
      return;
    }
    if (!ordersRes.ok || !sheetRes.ok || !wsRes.ok || !invRes.ok) return;
    setState({
      kind: "ok",
      orders: ordersRes.data.items,
      sheet: sheetRes.data,
      worksheets: wsRes.data.items,
      invoices: invRes.data.items,
    });
  }, []);

  useEffect(() => {
    void load(day);
  }, [day, load]);

  useEffect(() => {
    const timer = window.setInterval(() => void load(day, true), 60_000);
    return () => window.clearInterval(timer);
  }, [day, load]);

  const metrics = useMemo(() => {
    if (state.kind !== "ok") return null;
    const orders = state.orders;
    const orderIds = new Set(orders.map((o) => o.id));
    const confirmed = orders.filter((o) => o.status === "CONFIRMED");
    const drafts = orders.filter((o) => o.status === "DRAFT");
    const activeDrivers = state.sheet.drivers.filter(
      (d) => d.orders.length > 0,
    );
    const linkedWorksheets = state.worksheets.filter(
      (w) => w.orderId && orderIds.has(w.orderId),
    );
    const controlled = linkedWorksheets.filter(
      (w) => w.controlledAt || w.status === "CONTROLLED",
    );
    const discrepancies = linkedWorksheets.filter(
      (w) => w.controlResult === "FAIL",
    );
    const linkedInvoices = state.invoices.filter(
      (i) => i.salesOrderId && orderIds.has(i.salesOrderId),
    );
    const issued = linkedInvoices.filter((i) => i.status === "ISSUED");
    const draftInvoices = linkedInvoices.filter((i) => i.status === "DRAFT");
    return {
      orders,
      confirmed,
      drafts,
      ordersAmount: sumByCurrency(orders, locale),
      coveredOrders: state.sheet.totals.orderCount,
      drivers: activeDrivers,
      qtyText:
        state.sheet.totals.qtyByUom
          .map((q) => `${q.ordered}${q.uom ? ` ${q.uom}` : ""}`)
          .join(" · ") || "—",
      linkedWorksheets,
      controlled,
      discrepancies,
      linkedInvoices,
      issued,
      draftInvoices,
      invoicedAmount: sumByCurrency(issued, locale),
    };
  }, [state, locale]);

  function printSheets() {
    if (state.kind !== "ok") return;
    setPrintError(
      openPreparationPrint(state.sheet)
        ? null
        : "Pop-up bloquée — autorisez les fenêtres pour imprimer.",
    );
  }

  function exportStep(step: StepId) {
    if (state.kind !== "ok") return;
    const suffix = day.replace(/-/g, "");
    if (step === "order") {
      downloadCsv(`cycle-commandes-${suffix}.csv`, [
        ["Numéro", "Client", "Statut", "Livreur", "Montant", "Devise"],
        ...state.orders.map((o) => [
          o.number,
          o.customerName ?? o.customerCode ?? "",
          o.status,
          o.preferredDriverName ?? o.preferredDriver ?? "",
          o.amountTotal,
          o.currency,
        ]),
      ]);
      return;
    }
    if (step === "sheet") {
      downloadCsv(`cycle-feuilles-${suffix}.csv`, [
        ["Livreur", "Clients", "Commandes", "Quantités"],
        ...state.sheet.drivers
          .filter((d) => d.orders.length > 0)
          .map((d) => [
            d.driverLabel,
            d.clients.length,
            d.orders.length,
            d.totals.qtyByUom
              .map((q) => `${q.ordered}${q.uom ? ` ${q.uom}` : ""}`)
              .join(" + "),
          ]),
      ]);
      return;
    }
    if (step === "control") {
      downloadCsv(`cycle-controle-${suffix}.csv`, [
        ["Feuille", "Commande", "Statut", "Contrôle", "Note"],
        ...state.worksheets.map((w) => [
          w.number,
          w.orderId ?? "",
          w.status,
          w.controlResult ?? "",
          w.controlNote ?? "",
        ]),
      ]);
      return;
    }
    downloadCsv(`cycle-factures-${suffix}.csv`, [
      ["Facture", "Client", "Statut", "TTC", "Devise", "Émise le"],
      ...state.invoices
        .filter((i) => i.salesOrderId)
        .map((i) => [
          i.number,
          i.customerName ?? i.customerCode ?? "",
          i.status,
          i.amountTotal,
          i.currency,
          i.issuedAt ?? "",
        ]),
    ]);
  }

  function totalsSection(step: StepId): DocumentTotalsSection | null {
    if (!metrics) return null;
    if (step === "order") {
      return {
        label: "1 · Commandes",
        rows: [
          { label: "Commandes du jour", value: String(metrics.orders.length) },
          {
            label: "Confirmées / brouillons",
            value: `${metrics.confirmed.length} / ${metrics.drafts.length}`,
          },
          { label: "Montant commandé", value: metrics.ordersAmount, emphasis: true },
        ],
      };
    }
    if (step === "sheet") {
      return {
        label: "2 · Feuilles livreur",
        rows: [
          { label: "Livreurs actifs", value: String(metrics.drivers.length) },
          {
            label: "Commandes couvertes",
            value: `${metrics.coveredOrders} / ${metrics.orders.length}`,
          },
          { label: "Quantités à préparer", value: metrics.qtyText, emphasis: true },
        ],
      };
    }
    if (step === "control") {
      return {
        label: "3 · Contrôle marchandises",
        rows: [
          {
            label: "Feuilles liées",
            value: String(metrics.linkedWorksheets.length),
          },
          { label: "Contrôlées", value: String(metrics.controlled.length) },
          {
            label: "Écarts signalés",
            value: String(metrics.discrepancies.length),
            emphasis: true,
          },
        ],
      };
    }
    return {
      label: "4 · Facturation",
      rows: [
        { label: "Factures liées", value: String(metrics.linkedInvoices.length) },
        {
          label: "Émises / brouillons",
          value: `${metrics.issued.length} / ${metrics.draftInvoices.length}`,
        },
        { label: "Montant facturé", value: metrics.invoicedAmount, emphasis: true },
      ],
    };
  }

  function openStepTotals(step: StepId) {
    const section = totalsSection(step);
    if (!section) return;
    setTotals({
      title: STEPS.find((s) => s.id === step)?.title ?? "Total",
      subtitle: `${day} · total du jour`,
      sections: [section],
    });
  }

  function openGlobalTotals() {
    const sections = STEPS.map((s) => totalsSection(s.id)).filter(
      (s): s is DocumentTotalsSection => s !== null,
    );
    if (sections.length === 0) return;
    setTotals({
      title: "Total du jour",
      subtitle: `${day} · cycle complet`,
      sections,
      note: "Les montants sont séparés par devise ; les quantités restent par unité.",
    });
  }

  function stepActions(step: StepId): DocumentMenuAction[] {
    const def = STEPS.find((s) => s.id === step)!;
    const hasSheet = metrics?.coveredOrders ? metrics.coveredOrders > 0 : false;
    const actions: DocumentMenuAction[] = [
      {
        id: "open",
        label: "Ouvrir l'écran",
        icon: <ExternalLink />,
        onSelect: () => router.push(def.route),
      },
    ];
    if (step !== "invoice" && hasSheet) {
      actions.push({
        id: "print",
        label: "Imprimer les feuilles",
        icon: <Printer />,
        onSelect: printSheets,
      });
    }
    actions.push({
      id: "export",
      label: "Télécharger le CSV",
      icon: <Download />,
      separatorBefore: true,
      onSelect: () => exportStep(step),
    });
    actions.push({
      id: "total",
      label: "Total",
      hint: "Étape du jour",
      icon: <Sigma />,
      onSelect: () => openStepTotals(step),
    });
    return actions;
  }

  function cardMeta(step: StepId) {
    const def = STEPS.find((s) => s.id === step)!;
    return { title: def.title, subtitle: `${def.hint} · ${day}` };
  }

  function cardProgress(step: StepId): number {
    if (!metrics) return 0;
    if (step === "order") return ratio(metrics.confirmed.length, metrics.orders.length);
    if (step === "sheet") return ratio(metrics.coveredOrders, metrics.confirmed.length);
    if (step === "control")
      return ratio(metrics.controlled.length, metrics.linkedWorksheets.length);
    return ratio(metrics.issued.length, metrics.orders.length);
  }

  function cardTone(step: StepId): StepTone {
    if (!metrics || metrics.orders.length === 0) return "idle";
    if (step === "order")
      return metrics.drafts.length > 0 ? "active" : "done";
    if (step === "sheet")
      return metrics.coveredOrders >= metrics.confirmed.length ? "done" : "active";
    if (step === "control") {
      if (metrics.discrepancies.length > 0) return "alert";
      if (metrics.linkedWorksheets.length === 0) return "active";
      return metrics.controlled.length === metrics.linkedWorksheets.length
        ? "done"
        : "active";
    }
    if (metrics.issued.length === 0) return "active";
    return metrics.issued.length === metrics.orders.length ? "done" : "active";
  }

  function cardPrimary(step: StepId): string {
    if (!metrics) return "—";
    if (step === "order") return `${metrics.orders.length} commande${metrics.orders.length > 1 ? "s" : ""}`;
    if (step === "sheet") return `${metrics.drivers.length} livreur${metrics.drivers.length > 1 ? "s" : ""}`;
    if (step === "control")
      return `${metrics.controlled.length} / ${metrics.linkedWorksheets.length} contrôlée${metrics.controlled.length > 1 ? "s" : ""}`;
    return `${metrics.issued.length} facture${metrics.issued.length > 1 ? "s" : ""} émise${metrics.issued.length > 1 ? "s" : ""}`;
  }

  function cardRows(step: StepId): Array<{ label: string; value: string }> {
    if (!metrics) return [];
    if (step === "order")
      return [
        { label: "Confirmées", value: String(metrics.confirmed.length) },
        { label: "Brouillons", value: String(metrics.drafts.length) },
        { label: "Montant", value: metrics.ordersAmount },
      ];
    if (step === "sheet")
      return [
        { label: "Commandes couvertes", value: String(metrics.coveredOrders) },
        { label: "Quantités", value: metrics.qtyText },
      ];
    if (step === "control")
      return [
        { label: "Feuilles liées", value: String(metrics.linkedWorksheets.length) },
        { label: "Écarts", value: String(metrics.discrepancies.length) },
      ];
    return [
      { label: "Brouillons", value: String(metrics.draftInvoices.length) },
      { label: "Montant émis", value: metrics.invoicedAmount },
    ];
  }

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        breadcrumb={
          <Link href="/sales" className="hover:text-a-fg">
            Ventes
          </Link>
        }
        kicker="Ventes"
        title="Cycle de vente"
        description={erpListDescription(
          state.kind === "ok" ? state.orders.length : null,
          "commande → feuille livreur → contrôle → facturation · clic droit pour les raccourcis",
        )}
        primary={
          <AButton type="button" size="sm" onClick={() => router.push("/sales")}>
            Ouvrir les commandes
          </AButton>
        }
        more={
          <div className="flex flex-wrap items-center gap-2">
            <AInput
              type="date"
              value={day}
              aria-label="Jour du cycle"
              onChange={(e) => setDay(e.target.value || todayIso())}
            />
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Actualiser"
              title="Actualiser"
              onClick={() => void load(day)}
            >
              <RefreshCw className="size-4" aria-hidden />
            </AButton>
          </div>
        }
      />
      <APageBody>
        {printError ? (
          <p role="alert" className="text-[length:var(--a-text-sm)] text-a-danger">
            {printError}
          </p>
        ) : null}

        {state.kind === "loading" ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <ASkeleton className="h-64 w-full" />
            <ASkeleton className="h-64 w-full" />
            <ASkeleton className="h-64 w-full" />
            <ASkeleton className="h-64 w-full" />
          </div>
        ) : null}
        {state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : null}
        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load(day)}
          />
        ) : null}
        {state.kind === "ok" && state.orders.length === 0 ? (
          <AEmptyState
            title="Aucune commande ce jour"
            description="Choisissez une autre date ou créez une commande pour démarrer le cycle."
            actionLabel="Ouvrir les commandes"
            onAction={() => router.push("/sales")}
          />
        ) : null}

        {state.kind === "ok" && state.orders.length > 0 && metrics ? (
          <>
            <div
              className="flex flex-col gap-3 lg:flex-row lg:items-stretch"
              onContextMenu={(event) =>
                menu.openFromEvent(
                  event,
                  [
                    {
                      id: "refresh",
                      label: "Actualiser",
                      icon: <RefreshCw />,
                      onSelect: () => void load(day),
                    },
                    {
                      id: "print",
                      label: "Imprimer les feuilles",
                      icon: <Printer />,
                      disabled: metrics.drivers.length === 0,
                      onSelect: printSheets,
                    },
                    {
                      id: "total",
                      label: "Total général",
                      hint: "Les 4 étapes",
                      icon: <Sigma />,
                      separatorBefore: true,
                      onSelect: openGlobalTotals,
                    },
                  ],
                  { title: "Cycle de vente", subtitle: day },
                )
              }
            >
              {STEPS.map((step, index) => {
                const Glyph = GLYPHS[step.id];
                const tone = cardTone(step.id);
                const progress = cardProgress(step.id);
                const rows = cardRows(step.id);
                return (
                  <div
                    key={step.id}
                    className="flex min-w-0 flex-1 items-center gap-2"
                  >
                    <article
                      tabIndex={0}
                      role="link"
                      aria-label={`Étape ${index + 1} — ${step.title}`}
                      className={cn(
                        "a-card group relative flex min-h-[17rem] min-w-0 flex-1 cursor-pointer flex-col gap-2 rounded-[var(--a-radius-md)] p-4 transition",
                        "hover:border-a-accent/50 hover:shadow-[var(--a-shadow-card)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-a-accent",
                        tone === "alert" && "border-a-danger/40",
                      )}
                      onClick={() => router.push(step.route)}
                      onContextMenu={(event) =>
                        menu.openFromEvent(
                          event,
                          stepActions(step.id),
                          cardMeta(step.id),
                        )
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          router.push(step.route);
                          return;
                        }
                        menu.openFromKeyboard(
                          event,
                          stepActions(step.id),
                          cardMeta(step.id),
                        );
                      }}
                      onTouchStart={(event) =>
                        menu.longPressStart(
                          event,
                          stepActions(step.id),
                          cardMeta(step.id),
                        )
                      }
                      onTouchMove={menu.longPressMove}
                      onTouchEnd={menu.longPressCancel}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="a-mono text-[length:var(--a-text-xs)] font-medium text-a-fg-subtle">
                          Étape {index + 1}
                        </span>
                        <button
                          type="button"
                          aria-label={`Actions — ${step.title}`}
                          className="rounded-[var(--a-radius-sm)] p-1 text-a-fg-muted hover:bg-a-surface-3 hover:text-a-fg"
                          onClick={(event) => {
                            event.stopPropagation();
                            const rect =
                              event.currentTarget.getBoundingClientRect();
                            menu.openAt(
                              rect.left,
                              rect.bottom + 4,
                              stepActions(step.id),
                              cardMeta(step.id),
                            );
                          }}
                        >
                          <MoreHorizontal className="size-4" aria-hidden />
                        </button>
                      </div>

                      <div className={cn("self-start", TONE_TEXT[tone])}>
                        <Glyph />
                      </div>

                      <div>
                        <h2 className="text-[length:var(--a-text-sm)] font-medium">
                          {step.title}
                        </h2>
                        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {step.hint}
                        </p>
                      </div>

                      <p
                        className={cn(
                          "text-[length:var(--a-text-lg)] font-medium",
                          TONE_TEXT[tone],
                        )}
                      >
                        {cardPrimary(step.id)}
                      </p>

                      <dl className="space-y-1 text-[length:var(--a-text-xs)]">
                        {rows.map((row) => (
                          <div
                            key={row.label}
                            className="flex items-baseline justify-between gap-2"
                          >
                            <dt className="text-a-fg-muted">{row.label}</dt>
                            <dd className="a-mono a-tabular truncate text-right">
                              {row.value}
                            </dd>
                          </div>
                        ))}
                      </dl>

                      <div className="mt-auto space-y-1">
                        <div className="h-1.5 overflow-hidden rounded-full bg-a-surface-3">
                          <div
                            className={cn("h-full rounded-full", TONE_BAR[tone])}
                            style={{ width: `${Math.round(progress * 100)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <ABadge
                            tone={
                              tone === "done"
                                ? "success"
                                : tone === "alert"
                                  ? "danger"
                                  : tone === "active"
                                    ? "info"
                                    : "neutral"
                            }
                          >
                            {TONE_LABEL[tone]}
                          </ABadge>
                          <span className="inline-flex items-center gap-1 text-[length:var(--a-text-xs)] text-a-fg-muted group-hover:text-a-fg">
                            Ouvrir <ArrowRight className="size-3.5" aria-hidden />
                          </span>
                        </div>
                      </div>
                    </article>
                    {index < STEPS.length - 1 ? (
                      <ArrowRight
                        className="hidden size-5 shrink-0 text-a-fg-subtle xl:block"
                        aria-hidden
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-md)] border border-a-border-subtle bg-a-surface-2 px-3 py-2 text-[length:var(--a-text-sm)]">
              <p className="text-a-fg-muted">
                <span className="font-medium text-a-fg">{day}</span>
                {" · "}
                {metrics.confirmed.length} confirmée
                {metrics.confirmed.length > 1 ? "s" : ""} ·{" "}
                {metrics.drivers.length} feuille
                {metrics.drivers.length > 1 ? "s" : ""} ·{" "}
                {metrics.discrepancies.length} écart
                {metrics.discrepancies.length > 1 ? "s" : ""} ·{" "}
                {metrics.issued.length} facture
                {metrics.issued.length > 1 ? "s" : ""} émise
                {metrics.issued.length > 1 ? "s" : ""}
              </p>
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={openGlobalTotals}
              >
                <Sigma className="size-4" aria-hidden />
                Total général
              </AButton>
            </div>

            <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Clic droit (ou Maj+F10) sur une étape pour Aperçu, impression,
              export et total. Appui long sur tablette.
            </p>
          </>
        ) : null}
      </APageBody>

      <DocumentContextMenu state={menu.state} onClose={menu.close} />
      <DocumentTotalsDialog totals={totals} onClose={() => setTotals(null)} />
    </div>
  );
}
