"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  ADialog,
  AEmptyState,
  AField,
  AForbiddenState,
  AInput,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";
import { softSelect } from "@/lib/d294-ui";
import { fetchProducts, type Product } from "@/lib/products";
import * as print from "@/lib/print";
import { LabelGraphic } from "@/components/print/label-graphic";

const STATUS_TONE: Record<string, "neutral" | "warning" | "info" | "success" | "danger"> = {
  QUEUED: "warning",
  CLAIMED: "info",
  PRINTED: "success",
  FAILED: "danger",
};

const STATUS_LABEL: Record<string, string> = {
  QUEUED: "En file",
  CLAIMED: "Prise par l'agent",
  PRINTED: "Imprimée",
  FAILED: "Échec",
};

/** Same detection as the agent: TSC brand or common TSC model codes. */
const TSC_PRINTER_PATTERN =
  /(^|[^a-z0-9])(tsc|mh240|mh241|mh340|te200|te210|te244|te300|da210|da220|da240)([^a-z0-9]|$)/i;

function isTscPrinter(name: string): boolean {
  return TSC_PRINTER_PATTERN.test(name);
}

function printerNameOf(item: unknown): string | null {
  if (typeof item === "string") return item.trim() || null;
  if (
    item &&
    typeof item === "object" &&
    typeof (item as { name?: unknown }).name === "string"
  ) {
    return (item as { name: string }).name.trim() || null;
  }
  return null;
}

function payloadString(job: print.PrintJob, key: string): string | null {
  const value = job.payloadJson?.[key];
  return typeof value === "string" ? value : null;
}

function frDateTime(value: string | null, locale: string): string {
  if (!value) return "—";
  return formatIntlDateTime(value, locale, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type LineDraft = {
  copies: string;
  productionDate: string;
  dlc: string;
  templateId: string;
};

export function PrintTab({
  onOpenEditor,
}: {
  onOpenEditor?: (templateId?: string) => void;
}) {
  const intl = useIntlLocale();
  const [demand, setDemand] = useState<print.OrderDemand | null>(null);
  const [jobs, setJobs] = useState<print.PrintJob[]>([]);
  const [presets, setPresets] = useState<print.PrintPreset[]>([]);
  const [templates, setTemplates] = useState<print.PrintTemplate[]>([]);
  const [agents, setAgents] = useState<print.PrintAgent[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [state, setState] = useState<"loading" | "ok" | "forbidden" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
  const [customer, setCustomer] = useState("");
  const [family, setFamily] = useState("");
  const [lot, setLot] = useState("");
  const [printer, setPrinter] = useState("");
  const [jobStatus, setJobStatus] = useState<"" | print.PrintJobStatus>("");
  const [search, setSearch] = useState("");

  const [manual, setManual] = useState({
    templateId: "",
    productId: "",
    productionDate: "",
    dlc: "",
    copies: "1",
    printerName: "",
  });

  const [confirmOrder, setConfirmOrder] = useState<print.OrderDemandOrder | null>(null);
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({});
  const [confirmPrinter, setConfirmPrinter] = useState("");

  const loadAll = useCallback(async () => {
    setState("loading");
    const [demandRes, jobsRes, presetsRes, templatesRes, agentsRes, productsRes] =
      await Promise.all([
        print.fetchOrderDemand(),
        print.fetchPrintJobs({ limit: 50 }),
        print.fetchPrintPresets(),
        print.fetchPrintTemplates(),
        print.fetchPrintAgents(),
        fetchProducts(),
      ]);

    if (!demandRes.ok) {
      setState(demandRes.status === 403 ? "forbidden" : "error");
      setError(demandRes.message);
      return;
    }

    setDemand(demandRes.data);
    if (jobsRes.ok) setJobs(jobsRes.data);
    if (presetsRes.ok) setPresets(presetsRes.data);
    if (templatesRes.ok) {
      setTemplates(templatesRes.data);
      setManual((current) =>
        current.templateId
          ? current
          : { ...current, templateId: templatesRes.data[0]?.id ?? "" },
      );
    }
    if (agentsRes.ok) setAgents(agentsRes.data);
    if (productsRes.ok) setProducts(productsRes.data.items);
    setState("ok");
    setError(null);
  }, []);

  /** Same data without the skeleton — keeps the queue live while printing. */
  const refresh = useCallback(async () => {
    const [demandRes, jobsRes, agentsRes] = await Promise.all([
      print.fetchOrderDemand(),
      print.fetchPrintJobs({ limit: 50 }),
      print.fetchPrintAgents(),
    ]);
    if (demandRes.ok) setDemand(demandRes.data);
    if (jobsRes.ok) setJobs(jobsRes.data);
    if (agentsRes.ok) setAgents(agentsRes.data);
  }, []);

  /** Refresh models without the page skeleton (graphic upload, binding). */
  const reloadTemplates = useCallback(async () => {
    const res = await print.fetchPrintTemplates();
    if (res.ok) setTemplates(res.data);
  }, []);

  useEffect(() => {
    void loadAll();
    const timer = setInterval(() => void refresh(), 20_000);
    return () => clearInterval(timer);
  }, [loadAll, refresh]);

  const printerOptions = useMemo(() => {
    const names = new Set<string>();
    for (const agent of agents) {
      for (const item of agent.printersJson ?? []) {
        const name = printerNameOf(item);
        if (name) names.add(name);
      }
    }
    for (const job of jobs) {
      if (job.printerName) names.add(job.printerName);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [agents, jobs]);

  const tscPrinter = useMemo(() => {
    for (const agent of agents) {
      for (const item of agent.printersJson ?? []) {
        const name = printerNameOf(item);
        if (name && isTscPrinter(name)) return name;
      }
    }
    return null;
  }, [agents]);

  const filteredOrders = useMemo(() => {
    if (!demand) return [];
    const needle = search.trim().toLowerCase();
    return demand.orders
      .filter((order) => !customer || order.customerId === customer)
      .map((order) => ({
        ...order,
        lines: order.lines.filter(
          (line) =>
            (!family || line.family === family) &&
            (!lot || line.suggestedLotCode === lot) &&
            (!needle ||
              order.number.toLowerCase().includes(needle) ||
              (order.customerName ?? "").toLowerCase().includes(needle) ||
              (line.name ?? "").toLowerCase().includes(needle) ||
              (line.sku ?? "").toLowerCase().includes(needle)),
        ),
      }))
      .filter((order) => order.lines.length > 0);
  }, [demand, customer, family, lot, search]);

  const pendingOrders = useMemo(
    () =>
      filteredOrders.filter((order) =>
        order.lines.some((line) => !line.printed && line.templateId),
      ),
    [filteredOrders],
  );

  /** Printable lines of the current client/family/lot/search filter. */
  const filteredEntries = useMemo(
    () =>
      pendingOrders.flatMap((order) =>
        order.lines
          .filter((line) => !line.printed && line.queued === 0 && line.templateId)
          .map((line) => ({ orderId: order.id, line })),
      ),
    [pendingOrders],
  );

  /** All labels still to print today, every validated order — one-click batch. */
  const dayPending = useMemo(() => {
    if (!demand) return [] as Array<{ orderId: string; line: print.OrderDemandLine }>;
    return demand.orders.flatMap((order) =>
      order.lines
        .filter((line) => !line.printed && line.queued === 0)
        .map((line) => ({ orderId: order.id, line })),
    );
  }, [demand]);

  const dayPrintable = useMemo(
    () =>
      dayPending.filter(
        (entry) => Boolean(entry.line.templateId) && Boolean(entry.line.suggestedDlc),
      ),
    [dayPending],
  );

  const dayDatesMissing = useMemo(
    () =>
      dayPending.filter(
        (entry) => Boolean(entry.line.templateId) && !entry.line.suggestedDlc,
      ),
    [dayPending],
  );

  const visibleJobs = useMemo(
    () =>
      jobs.filter(
        (job) =>
          (!printer || job.printerName === printer) &&
          (!jobStatus || job.status === jobStatus),
      ),
    [jobs, printer, jobStatus],
  );

  const confirmLines = useMemo(
    () =>
      confirmOrder
        ? confirmOrder.lines.filter((line) => !line.printed && line.queued === 0)
        : [],
    [confirmOrder],
  );

  function draftCopies(line: print.OrderDemandLine): number {
    const value = Number(drafts[line.id]?.copies);
    return Number.isFinite(value) && value > 0
      ? Math.min(500, Math.floor(value))
      : line.copies;
  }

  const confirmTotal = useMemo(
    () =>
      confirmLines.reduce(
        (sum, line) => (drafts[line.id]?.templateId ? sum + draftCopies(line) : sum),
        0,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [confirmLines, drafts],
  );

  function toggleOrder(orderId: string) {
    setSelectedOrders((current) => {
      const next = new Set(current);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  }

  async function createJobs(body: Parameters<typeof print.createOrderJobs>[0], key: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    const res = await print.createOrderJobs({
      ...body,
      printerName: body.printerName || printer || undefined,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return 0;
    }
    setNotice(
      `Étiquettes mises en file : ${res.data.labels}.` +
        (res.data.skipped.length
          ? ` Lignes ignorées : ${res.data.skipped.length}.`
          : ""),
    );
    setSelectedOrders(new Set());
    print.notifyPrintDemandChanged();
    await loadAll();
    return res.data.created;
  }

  /** Queues the given lines, keeping each line's template, dates and copies. */
  async function printLines(
    entries: Array<{ orderId: string; line: print.OrderDemandLine }>,
    key: string,
    label: string,
  ) {
    if (entries.length === 0) {
      setError("Aucune étiquette imprimable pour ce filtre.");
      return;
    }
    const created = await createJobs(
      {
        orderIds: [...new Set(entries.map((entry) => entry.orderId))],
        lines: entries.map(({ line }) => ({
          orderLineId: line.id,
          copies: line.copies,
          templateId: line.templateId ?? undefined,
          productionDate: line.suggestedProductionDate,
          dlc: line.suggestedDlc ?? undefined,
        })),
      },
      key,
    );
    if (created > 0) {
      setNotice(`${label} : ${created} ligne(s) mises en file.`);
    }
  }

  async function onPrintDay() {
    if (dayPrintable.length === 0) {
      setError(
        dayDatesMissing.length > 0
          ? "Aucune étiquette imprimable : renseignez une DLC (durée de vie produit ou certificat)."
          : "Aucune étiquette imprimable : rattachez un modèle aux lignes.",
      );
      return;
    }
    const orderIds = [...new Set(dayPrintable.map((entry) => entry.orderId))];
    const created = await createJobs(
      {
        orderIds,
        lines: dayPrintable.map(({ line }) => ({
          orderLineId: line.id,
          copies: line.copies,
          templateId: line.templateId ?? undefined,
          productionDate: line.suggestedProductionDate,
          dlc: line.suggestedDlc ?? undefined,
        })),
      },
      "day",
    );
    if (created > 0) {
      const missing = dayPending.length - dayPrintable.length;
      setNotice(
        `Étiquettes du jour : ${created} ligne(s) mises en file.` +
          (missing > 0
            ? ` ${missing} ligne(s) sans modèle ou sans DLC ignorée(s).`
            : ""),
      );
    }
  }

  function openConfirm(order: print.OrderDemandOrder) {
    const next: Record<string, LineDraft> = {};
    for (const line of order.lines) {
      if (line.printed || line.queued > 0) continue;
      next[line.id] = {
        copies: String(line.copies),
        productionDate: line.suggestedProductionDate ?? "",
        dlc: line.suggestedDlc ?? "",
        templateId: line.templateId ?? "",
      };
    }
    setDrafts(next);
    setConfirmPrinter(printer);
    setConfirmOrder(order);
    setError(null);
    setNotice(null);
  }

  function closeConfirm() {
    setConfirmOrder(null);
    setDrafts({});
    setError(null);
  }

  function updateDraft(lineId: string, patch: Partial<LineDraft>) {
    setDrafts((current) => ({
      ...current,
      [lineId]: { ...current[lineId], ...patch },
    }));
  }

  async function onConfirmOrder() {
    if (!confirmOrder) return;
    const lines = confirmLines
      .map((line) => ({ line, draft: drafts[line.id] }))
      .filter(
        (entry): entry is { line: print.OrderDemandLine; draft: LineDraft } =>
          Boolean(entry.draft?.templateId),
      );
    if (lines.length === 0) {
      setError("Sélectionnez un modèle pour au moins une ligne.");
      return;
    }
    const missingDates = lines.find(
      ({ draft }) => !draft.productionDate || !draft.dlc,
    );
    if (missingDates) {
      setError(
        `Dates requises pour ${missingDates.line.name ?? missingDates.line.sku ?? "la ligne"}.`,
      );
      return;
    }
    setBusy("confirm");
    setError(null);
    setNotice(null);
    const res = await print.createOrderJobs({
      orderIds: [confirmOrder.id],
      printerName: confirmPrinter || undefined,
      lines: lines.map(({ line, draft }) => ({
        orderLineId: line.id,
        copies: draftCopies(line),
        templateId: draft.templateId || undefined,
        productionDate: draft.productionDate,
        dlc: draft.dlc,
      })),
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice(
      `Étiquettes mises en file : ${res.data.labels}.` +
        (res.data.skipped.length
          ? ` Lignes ignorées : ${res.data.skipped.length}.`
          : ""),
    );
    setConfirmOrder(null);
    setDrafts({});
    print.notifyPrintDemandChanged();
    await loadAll();
  }

  async function onDownloadZip() {
    setBusy("zip");
    setError(null);
    setNotice(null);
    const selected = [...selectedOrders];
    const targetOrderIds =
      selected.length > 0
        ? selected
        : pendingOrders.map((order) => order.id);

    if (targetOrderIds.length === 0 && !family) {
      setBusy(null);
      setError("Aucune étiquette à générer.");
      return;
    }

    const created = await print.createOrderJobs({
      ...(targetOrderIds.length ? { orderIds: targetOrderIds } : {}),
      ...(family ? { typeKeys: [family] } : {}),
      printerName: printer || undefined,
    });
    if (!created.ok) {
      setBusy(null);
      setError(created.message);
      return;
    }
    const zip = await print.downloadLabelsZip({
      status: "QUEUED",
      ...(targetOrderIds.length ? { orderIds: targetOrderIds } : {}),
      ...(family ? { typeKeys: [family] } : {}),
    });
    setBusy(null);
    if (!zip.ok) {
      setError(zip.message);
      return;
    }
    setNotice("Dossier ZIP téléchargé.");
    await loadAll();
  }

  async function onInstallPreset(code: string, force = false) {
    setBusy(`preset:${code}`);
    setError(null);
    const res = await print.installPrintPreset(code, force);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice(`Modèle « ${code} » installé.`);
    await loadAll();
  }

  async function onBindTemplate(templateId: string, productId: string) {
    setBusy(`bind:${templateId}`);
    setError(null);
    const res = await print.updatePrintTemplate(templateId, {
      productId: productId || null,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    await loadAll();
  }

  async function onBindLine(productId: string, templateId: string) {
    setBusy(`bind-line:${productId}`);
    setError(null);
    setNotice(null);
    const res = await print.bindProductTemplate(productId, templateId);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice(
      res.data.cloned
        ? `Modèle dupliqué pour ce produit (${res.data.code ?? templateId}).`
        : "Modèle rattaché au produit.",
    );
    await loadAll();
  }

  async function onManualCreate() {
    if (!manual.templateId) {
      setError("Choisissez un modèle d'impression.");
      return;
    }
    setBusy("manual");
    setError(null);
    setNotice(null);
    const res = await print.createPrintJob({
      templateId: manual.templateId,
      productId: manual.productId || undefined,
      copies: Number(manual.copies) || 1,
      printerName: manual.printerName || printer || undefined,
      productionDate: manual.productionDate || undefined,
      dlc: manual.dlc || undefined,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice("Étiquette mise en file.");
    await loadAll();
  }

  async function onReprint(jobId: string) {
    setBusy(`reprint:${jobId}`);
    setError(null);
    const res = await print.reprintJob(jobId, {
      printerName: printer || undefined,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice("Réimpression mise en file.");
    await loadAll();
  }

  async function onCancel(jobId: string) {
    setBusy(`cancel:${jobId}`);
    setError(null);
    setNotice(null);
    const res = await print.cancelPrintJob(jobId);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice("Étiquette retirée de la file.");
    await loadAll();
  }

  async function onRetry(jobId: string) {
    setBusy(`retry:${jobId}`);
    setError(null);
    setNotice(null);
    const res = await print.retryPrintJob(jobId);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice("Étiquette remise en file avec un nouveau budget d'essais.");
    await refresh();
  }

  if (state === "loading") return <ASkeleton />;
  if (state === "forbidden") {
    return <AForbiddenState message="Module Imprimerie désactivé pour cette société." />;
  }
  if (state === "error" || !demand) {
    return (
      <AEmptyState
        title="Imprimerie indisponible"
        description={error ?? "Impossible de charger le module."}
      />
    );
  }

  return (
    <div className="space-y-5">
      {error ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
          {notice}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">Étiquettes à imprimer</p>
          <p className="a-tabular text-[length:var(--a-text-2xl)] font-semibold">
            {demand.totals.pendingLabels}
          </p>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {demand.totals.pendingLines}{" "}
            {demand.totals.pendingLines > 1 ? "lignes" : "ligne"} ·{" "}
            {demand.totals.orders}{" "}
            {demand.totals.orders > 1 ? "commandes" : "commande"}
          </p>
        </div>
        <div className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">Sans modèle associé</p>
          <p className="a-tabular text-[length:var(--a-text-2xl)] font-semibold">
            {demand.totals.unmappedLines}
          </p>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            Lignes à rattacher à un produit
          </p>
        </div>
        <div className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">Agents connectés</p>
          <p className="a-tabular text-[length:var(--a-text-2xl)] font-semibold">
            {agents.filter((agent) => agent.online).length}/{agents.length}
          </p>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {tscPrinter ? `TSC détectée : ${tscPrinter}` : "Aucune TSC détectée"}
          </p>
        </div>
      </div>

      <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[length:var(--a-text-sm)] font-medium">Modèles d&apos;impression</h3>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Un seul éditeur visuel pour tous les modèles : glissez les champs sur
              l&apos;étiquette préimprimée, puis calibrez la TSC.
            </p>
          </div>
          <AButton onClick={() => onOpenEditor?.()}>
            Ouvrir l&apos;éditeur visuel
          </AButton>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {presets.map((preset) => {
            const installed = preset.installedTemplateId
              ? templates.find((template) => template.id === preset.installedTemplateId)
              : undefined;
            return (
              <div key={preset.code} className="rounded-[var(--a-radius-sm)] border border-a-stroke p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[length:var(--a-text-sm)] font-medium">{preset.name}</p>
                    <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      {preset.code} · {preset.widthMm} × {preset.heightMm} mm
                    </p>
                  </div>
                  <ABadge tone={installed ? "success" : "neutral"}>
                    {installed ? "Installé" : "Non installé"}
                  </ABadge>
                </div>
                {installed ? (
                  <div className="mt-3 space-y-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <AField label="Produit rattaché">
                        <select
                          className={softSelect}
                          value={installed.productId ?? ""}
                          onChange={(event) =>
                            void onBindTemplate(installed.id, event.target.value)
                          }
                          aria-label={`Produit du modèle ${preset.code}`}
                        >
                          <option value="">— Aucun —</option>
                          {products.map((product) => (
                            <option key={product.id} value={product.id}>
                              {product.sku} · {product.name}
                            </option>
                          ))}
                        </select>
                      </AField>
                      <div className="flex items-end">
                        <AButton
                          variant="secondary"
                          onClick={() => void onInstallPreset(preset.code, true)}
                          disabled={busy === `preset:${preset.code}`}
                        >
                          Réinstaller le modèle
                        </AButton>
                      </div>
                    </div>
                    <AButton
                      variant="secondary"
                      onClick={() => onOpenEditor?.(installed.id)}
                    >
                      Modifier dans l&apos;éditeur
                    </AButton>
                    <div className="border-t border-a-stroke pt-3">
                      <LabelGraphic
                        templateId={installed.id}
                        code={installed.code}
                        hasBackground={installed.hasBackground}
                        updatedAt={installed.updatedAt}
                        onChange={() => void reloadTemplates()}
                        compact
                      />
                    </div>
                  </div>
                ) : (
                  <AButton
                    className="mt-3"
                    onClick={() => void onInstallPreset(preset.code)}
                    disabled={busy === `preset:${preset.code}`}
                  >
                    Installer le modèle
                  </AButton>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-[length:var(--a-text-sm)] font-medium">À imprimer — commandes validées</h3>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Exemplaires calculés depuis la règle du produit (kg, unité ou
              conditionnement). Dates et lot préremplis depuis le certificat de
              salubrité du jour, modifiables avant mise en file. Filtrez par
              client, famille ou lot puis imprimez le lot filtré.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <AField label="Client">
              <select
                className={softSelect}
                value={customer}
                onChange={(event) => setCustomer(event.target.value)}
                aria-label="Filtrer par client"
              >
                <option value="">Tous clients</option>
                {demand.customers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.code}
                  </option>
                ))}
              </select>
            </AField>
            <AField label="Famille">
              <select
                className={softSelect}
                value={family}
                onChange={(event) => setFamily(event.target.value)}
                aria-label="Filtrer par famille"
              >
                <option value="">Toutes familles</option>
                {demand.families.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </AField>
            <AField label="Lot">
              <select
                className={softSelect}
                value={lot}
                onChange={(event) => setLot(event.target.value)}
                aria-label="Filtrer par lot"
              >
                <option value="">Tous lots</option>
                {demand.lots.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </AField>
            <AField label="Imprimante">
              <select
                className={softSelect}
                value={printer}
                onChange={(event) => setPrinter(event.target.value)}
                aria-label="Choisir l'imprimante"
              >
                <option value="">
                  {tscPrinter
                    ? `Imprimante par défaut (${tscPrinter})`
                    : "Imprimante par défaut"}
                </option>
                {printerOptions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </AField>
            <AField label="Rechercher" htmlFor="labels-search">
              <AInput
                id="labels-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Commande, produit, SKU…"
              />
            </AField>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          <AButton
            onClick={() =>
              void createJobs({ orderIds: [...selectedOrders] }, "selection")
            }
            disabled={selectedOrders.size === 0 || busy !== null}
          >
            Imprimer la sélection ({selectedOrders.size})
          </AButton>
          <AButton
            variant="secondary"
            onClick={() => void printLines(filteredEntries, "client", "Client")}
            disabled={!customer || filteredEntries.length === 0 || busy !== null}
          >
            Imprimer par client ({filteredEntries.length})
          </AButton>
          <AButton
            variant="secondary"
            onClick={() => void printLines(filteredEntries, "family", "Famille")}
            disabled={!family || filteredEntries.length === 0 || busy !== null}
          >
            Imprimer par famille ({filteredEntries.length})
          </AButton>
          <AButton
            variant="secondary"
            onClick={() => void printLines(filteredEntries, "lot", "Lot")}
            disabled={!lot || filteredEntries.length === 0 || busy !== null}
          >
            Imprimer par lot ({filteredEntries.length})
          </AButton>
          <AButton variant="secondary" onClick={() => void onDownloadZip()} disabled={busy !== null}>
            {busy === "zip" ? "Génération…" : "Télécharger le dossier ZIP"}
          </AButton>
          <AButton
            onClick={() => void onPrintDay()}
            disabled={dayPrintable.length === 0 || busy !== null}
          >
            {busy === "day"
              ? "Mise en file…"
              : `Imprimer toutes les étiquettes du jour (${dayPrintable.length})`}
          </AButton>
          <AButton
            variant="ghost"
            onClick={() =>
              void createJobs(
                { orderIds: pendingOrders.map((order) => order.id) },
                "all",
              )
            }
            disabled={pendingOrders.length === 0 || busy !== null}
          >
            Tout mettre en file
          </AButton>
        </div>

        {filteredOrders.length === 0 ? (
          <AEmptyState
            title="Aucune commande validée"
            description="Les commandes confirmées apparaîtront ici avec leurs étiquettes."
          />
        ) : (
          <ASoftTable className="min-w-[72rem]">
            <ASoftThead>
              <tr>
                <ASoftTh> </ASoftTh>
                <ASoftTh>Commande</ASoftTh>
                <ASoftTh>Client</ASoftTh>
                <ASoftTh>Produit</ASoftTh>
                <ASoftTh>Famille</ASoftTh>
                <ASoftTh>Qté</ASoftTh>
                <ASoftTh>Étiquettes</ASoftTh>
                <ASoftTh>Modèle</ASoftTh>
                <ASoftTh>Action</ASoftTh>
              </tr>
            </ASoftThead>
            <tbody>
              {filteredOrders.map((order) => (
                <OrderRows
                  key={order.id}
                  order={order}
                  selected={selectedOrders.has(order.id)}
                  onToggle={() => toggleOrder(order.id)}
                  onPrint={() => openConfirm(order)}
                  onBind={(productId, templateId) =>
                    void onBindLine(productId, templateId)
                  }
                  onEditTemplate={(templateId) => onOpenEditor?.(templateId)}
                  templates={templates.filter((template) => template.active)}
                  busy={busy}
                />
              ))}
            </tbody>
          </ASoftTable>
        )}
      </section>

      <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
        <h3 className="mb-3 text-[length:var(--a-text-sm)] font-medium">Impression manuelle</h3>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <AField label="Modèle" htmlFor="labels-manual-template">
            <select
              id="labels-manual-template"
              className={softSelect}
              value={manual.templateId}
              onChange={(event) => setManual({ ...manual, templateId: event.target.value })}
            >
              <option value="">— Choisir —</option>
              {templates
                .filter((template) => template.active)
                .map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.code} · {template.name}
                    {template.customerName ? ` · ${template.customerName}` : ""}
                  </option>
                ))}
            </select>
          </AField>
          <AField label="Produit" htmlFor="labels-manual-product">
            <select
              id="labels-manual-product"
              className={softSelect}
              value={manual.productId}
              onChange={(event) => setManual({ ...manual, productId: event.target.value })}
            >
              <option value="">— Aucun —</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.sku} · {product.name}
                </option>
              ))}
            </select>
          </AField>
          <AField label="Date production" htmlFor="labels-manual-production-date">
            <AInput
              id="labels-manual-production-date"
              type="date"
              value={manual.productionDate}
              onChange={(event) => setManual({ ...manual, productionDate: event.target.value })}
            />
          </AField>
          <AField label="DLC" htmlFor="labels-manual-dlc">
            <AInput
              id="labels-manual-dlc"
              type="date"
              value={manual.dlc}
              onChange={(event) => setManual({ ...manual, dlc: event.target.value })}
            />
          </AField>
          <AField label="Exemplaires" htmlFor="labels-manual-copies">
            <AInput
              id="labels-manual-copies"
              type="number"
              min={1}
              max={20}
              value={manual.copies}
              onChange={(event) => setManual({ ...manual, copies: event.target.value })}
            />
          </AField>
          <div className="flex items-end">
            <AButton onClick={() => void onManualCreate()} disabled={busy !== null}>
              Mettre en file
            </AButton>
          </div>
        </div>
        <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-subtle">
          Dates et lot laissés vides : repris du certificat de salubrité du jour
          pour le produit sélectionné.
        </p>
      </section>

      <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[length:var(--a-text-sm)] font-medium">File d&apos;impression</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className={softSelect}
              value={jobStatus}
              onChange={(event) =>
                setJobStatus(event.target.value as "" | print.PrintJobStatus)
              }
              aria-label="Filtrer par statut"
            >
              <option value="">Tous les statuts</option>
              <option value="QUEUED">En file</option>
              <option value="CLAIMED">Prise par l&apos;agent</option>
              <option value="PRINTED">Imprimée</option>
              <option value="FAILED">Échec</option>
            </select>
            <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              {printer ? `Filtrée sur ${printer}` : "Toutes imprimantes"} ·{" "}
              {visibleJobs.length} sur {jobs.length}
            </p>
          </div>
        </div>
        {visibleJobs.length === 0 ? (
          <AEmptyState title="File vide" description="Les étiquettes mises en file apparaîtront ici." />
        ) : (
          <ASoftTable className="min-w-[56rem]">
            <ASoftThead>
              <tr>
                <ASoftTh>Créée</ASoftTh>
                <ASoftTh>Étiquette</ASoftTh>
                <ASoftTh>Commande</ASoftTh>
                <ASoftTh>Statut</ASoftTh>
                <ASoftTh>Ex.</ASoftTh>
                <ASoftTh>Essais</ASoftTh>
                <ASoftTh>Imprimante</ASoftTh>
                <ASoftTh>Actions</ASoftTh>
              </tr>
            </ASoftThead>
            <tbody>
              {visibleJobs.map((job) => (
                <ASoftTr key={job.id}>
                  <ASoftTd className="a-mono text-a-fg-subtle">{frDateTime(job.createdAt, intl)}</ASoftTd>
                  <ASoftTd>{payloadString(job, "templateCode") ?? job.templateId.slice(0, 8)}</ASoftTd>
                  <ASoftTd>{payloadString(job, "orderNumber") ?? "—"}</ASoftTd>
                  <ASoftTd>
                    <ABadge tone={STATUS_TONE[job.status] ?? "neutral"}>
                      {STATUS_LABEL[job.status] ?? job.status}
                    </ABadge>
                    {job.status === "FAILED" && job.error ? (
                      <p className="mt-1 max-w-[16rem] truncate text-[length:var(--a-text-xs)] text-a-danger-fg" title={job.error}>
                        {job.error}
                      </p>
                    ) : null}
                    {job.nextAttemptAt ? (
                      <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                        Nouvel essai {frDateTime(job.nextAttemptAt, intl)}
                      </p>
                    ) : null}
                  </ASoftTd>
                  <ASoftTd className="a-tabular">{job.copies}</ASoftTd>
                  <ASoftTd className="a-tabular text-a-fg-subtle">{job.attempts ?? 0}</ASoftTd>
                  <ASoftTd>{job.printerName ?? "—"}</ASoftTd>
                  <ASoftTd>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={print.printJobPdfUrl(job.id)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[length:var(--a-text-xs)] text-a-accent hover:underline"
                      >
                        Aperçu PDF
                      </a>
                      <AButton
                        variant="ghost"
                        onClick={() => void onReprint(job.id)}
                        disabled={busy !== null}
                      >
                        Réimprimer
                      </AButton>
                      {job.status === "QUEUED" ? (
                        <AButton
                          variant="ghost"
                          onClick={() => void onCancel(job.id)}
                          disabled={busy !== null}
                        >
                          {busy === `cancel:${job.id}` ? "Annulation…" : "Annuler"}
                        </AButton>
                      ) : null}
                      {job.status === "FAILED" ? (
                        <AButton
                          variant="ghost"
                          onClick={() => void onRetry(job.id)}
                          disabled={busy !== null}
                        >
                          {busy === `retry:${job.id}` ? "Relance…" : "Réessayer"}
                        </AButton>
                      ) : null}
                    </div>
                  </ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        )}
      </section>

      <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[length:var(--a-text-sm)] font-medium">Agents d&apos;impression</h3>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {agents.filter((agent) => agent.online).length} en ligne sur {agents.length}
          </p>
        </div>
        {agents.length === 0 ? (
          <AEmptyState
            title="Aucun agent"
            description="Lancez AUTHORITY-X en mode agent sur le poste relié à la TSC MH241."
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {agents.map((agent) => (
              <AgentCard
                key={agent.id}
                agent={agent}
                templates={templates}
                onSaved={refresh}
              />
            ))}
          </div>
        )}
      </section>

      <ADialog
        open={confirmOrder !== null}
        onOpenChange={(open) => {
          if (!open) closeConfirm();
        }}
        title="Confirmer l'impression"
        description="Ajustez les exemplaires, les dates et le modèle de chaque ligne, puis mettez la commande en file pour l'agent d'impression."
        size="lg"
        footer={
          <>
            <AButton variant="ghost" onClick={closeConfirm} disabled={busy !== null}>
              Annuler
            </AButton>
            <AButton
              onClick={() => void onConfirmOrder()}
              disabled={busy !== null || confirmTotal === 0}
            >
              {busy === "confirm"
                ? "Mise en file…"
                : `Mettre en file (${confirmTotal} étiquette${confirmTotal > 1 ? "s" : ""})`}
            </AButton>
          </>
        }
      >
        <div className="space-y-3">
          {confirmOrder ? (
            <p className="text-[length:var(--a-text-sm)]">
              <span className="text-a-fg-subtle">Commande : </span>
              <span className="a-mono font-medium">{confirmOrder.number}</span>
            </p>
          ) : null}
          <AField label="Imprimante cible">
            <select
              className={softSelect}
              value={confirmPrinter}
              onChange={(event) => setConfirmPrinter(event.target.value)}
              aria-label="Imprimante cible de la commande"
            >
              <option value="">
                {tscPrinter
                  ? `Imprimante par défaut (${tscPrinter})`
                  : "Imprimante par défaut"}
              </option>
              {printerOptions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </AField>

          {confirmLines.map((line) => {
            const draft = drafts[line.id];
            if (!draft) return null;
            return (
              <div
                key={line.id}
                className="rounded-[var(--a-radius-sm)] border border-a-stroke p-3"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[length:var(--a-text-sm)] font-medium">
                      {line.name ?? line.sku ?? `Ligne ${line.lineNo}`}
                    </p>
                    <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      L{line.lineNo} · {line.qty} {line.uom ?? ""} ·{" "}
                      {line.family ?? "—"}
                      {line.netWeightG ? ` · ${line.netWeightG} g/cond.` : ""}
                      {line.labelRule && line.labelRule !== "AUTO"
                        ? ` · ${line.labelRule}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {line.datesFromCertificate ? (
                      <ABadge tone="info">
                        Certificat du jour
                        {line.suggestedLotCode ? ` · ${line.suggestedLotCode}` : ""}
                      </ABadge>
                    ) : null}
                    {line.queued > 0 ? (
                      <ABadge tone="warning">{line.queued} déjà en file</ABadge>
                    ) : null}
                    {!line.templateId ? <ABadge tone="danger">Sans modèle</ABadge> : null}
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-4">
                  <AField label="Exemplaires">
                    <AInput
                      type="number"
                      min={1}
                      max={500}
                      value={draft.copies}
                      onChange={(event) =>
                        updateDraft(line.id, { copies: event.target.value })
                      }
                      aria-label={`Exemplaires ${line.name ?? line.sku ?? line.lineNo}`}
                    />
                  </AField>
                  <AField label="Date production">
                    <AInput
                      type="date"
                      value={draft.productionDate}
                      onChange={(event) =>
                        updateDraft(line.id, { productionDate: event.target.value })
                      }
                      aria-label={`Date de production ${line.name ?? line.sku ?? line.lineNo}`}
                    />
                  </AField>
                  <AField label="DLC">
                    <AInput
                      type="date"
                      value={draft.dlc}
                      onChange={(event) => updateDraft(line.id, { dlc: event.target.value })}
                      aria-label={`DLC ${line.name ?? line.sku ?? line.lineNo}`}
                    />
                  </AField>
                  <AField label="Modèle">
                    <select
                      className={softSelect}
                      value={draft.templateId}
                      onChange={(event) =>
                        updateDraft(line.id, { templateId: event.target.value })
                      }
                      aria-label={`Modèle ${line.name ?? line.sku ?? line.lineNo}`}
                    >
                      <option value="">— Choisir —</option>
                      {templates
                        .filter((template) => template.active)
                        .map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.code} · {template.name}
                          </option>
                        ))}
                    </select>
                  </AField>
                </div>
              </div>
            );
          })}

          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            Dates et lot viennent du certificat de salubrité du jour ; une date
            saisie ici reste prioritaire. Le nombre d&apos;étiquettes suit la
            règle du produit et les lignes laissées sans modèle ne seront pas
            mises en file.
          </p>
        </div>
      </ADialog>
    </div>
  );
}

function CounterChip({ label, value }: { label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-a-surface-2 px-2.5 py-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
      {label}
      <span className="a-tabular font-medium text-a-fg">{value}</span>
    </span>
  );
}

/** Station settings: display name, default printer and per-template routes. */
function AgentCard({
  agent,
  templates,
  onSaved,
}: {
  agent: print.PrintAgent;
  templates: print.PrintTemplate[];
  onSaved: () => Promise<void>;
}) {
  const intl = useIntlLocale();
  const printers = useMemo(() => {
    const names = new Set<string>();
    for (const item of agent.printersJson ?? []) {
      const name = printerNameOf(item);
      if (name) names.add(name);
    }
    if (agent.defaultPrinter) names.add(agent.defaultPrinter);
    for (const route of agent.routes) {
      if (route.printerName) names.add(route.printerName);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [agent]);

  const [name, setName] = useState(agent.name ?? "");
  const [defaultPrinter, setDefaultPrinter] = useState(agent.defaultPrinter ?? "");
  const [routes, setRoutes] = useState(() =>
    agent.routes.map((route) => ({ ...route })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setName(agent.name ?? "");
    setDefaultPrinter(agent.defaultPrinter ?? "");
    setRoutes(agent.routes.map((route) => ({ ...route })));
  }, [agent]);

  async function save() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await print.updatePrintAgent(agent.id, {
      name: name.trim() || null,
      defaultPrinter: defaultPrinter || null,
      routes: routes.filter((route) => route.templateId && route.printerName),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice("Routage enregistré.");
    await onSaved();
  }

  const counters = agent.counters;

  return (
    <article className="rounded-[var(--a-radius-md)] border border-a-stroke bg-a-surface-2/40 p-3">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-[length:var(--a-text-sm)] font-medium">
              {agent.name?.trim() || agent.hostname}
            </p>
            <ABadge tone={agent.online ? "success" : "neutral"}>
              {agent.online ? "En ligne" : "Hors ligne"}
            </ABadge>
          </div>
          <p className="a-mono text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {agent.hostname} · v{agent.appVersion ?? "—"} · vue {frDateTime(agent.lastSeenAt, intl)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <CounterChip label="En attente" value={counters.queued + counters.claimed} />
          <CounterChip label="Imprimées 24 h" value={counters.printed24h} />
          <CounterChip label="Échecs 24 h" value={counters.failed24h} />
        </div>
      </header>

      <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-subtle">
        Dernière impression : {counters.lastPrintedAt ? frDateTime(counters.lastPrintedAt, intl) : "—"}
      </p>

      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <AField label="Nom du poste" htmlFor={`labels-agent-name-${agent.id}`}>
          <AInput
            id={`labels-agent-name-${agent.id}`}
            value={name}
            maxLength={80}
            placeholder={agent.hostname}
            onChange={(event) => setName(event.target.value)}
          />
        </AField>
        <AField
          label="Imprimante par défaut"
          htmlFor={`labels-agent-printer-${agent.id}`}
        >
          <select
            id={`labels-agent-printer-${agent.id}`}
            className={softSelect}
            value={defaultPrinter}
            onChange={(event) => setDefaultPrinter(event.target.value)}
          >
            <option value="">— Aucune —</option>
            {printers.map((printerName) => (
              <option key={printerName} value={printerName}>
                {printerName}
                {isTscPrinter(printerName) ? " (TSC)" : ""}
              </option>
            ))}
          </select>
        </AField>
      </div>

      <div className="mt-3">
        <p className="mb-1.5 text-[length:var(--a-text-xs)] font-medium text-a-fg-muted">
          Routage par étiquette
        </p>
        {routes.length === 0 ? (
          <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            Aucune route : toutes les étiquettes partent sur l&apos;imprimante par défaut.
          </p>
        ) : (
          <div className="space-y-2">
            {routes.map((route, index) => (
              <div key={index} className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
                <select
                  className={softSelect}
                  value={route.templateId}
                  aria-label="Modèle d'étiquette"
                  onChange={(event) =>
                    setRoutes((current) =>
                      current.map((row, i) =>
                        i === index ? { ...row, templateId: event.target.value } : row,
                      ),
                    )
                  }
                >
                  <option value="">— Modèle —</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.code} · {template.name}
                    </option>
                  ))}
                </select>
                <select
                  className={softSelect}
                  value={route.printerName}
                  aria-label="Imprimante cible"
                  onChange={(event) =>
                    setRoutes((current) =>
                      current.map((row, i) =>
                        i === index ? { ...row, printerName: event.target.value } : row,
                      ),
                    )
                  }
                >
                  <option value="">— Imprimante —</option>
                  {printers.map((printerName) => (
                    <option key={printerName} value={printerName}>
                      {printerName}
                    </option>
                  ))}
                </select>
                <AButton
                  variant="ghost"
                  onClick={() => setRoutes((current) => current.filter((_, i) => i !== index))}
                  disabled={busy}
                >
                  Retirer
                </AButton>
              </div>
            ))}
          </div>
        )}
        {printers.length === 0 ? (
          <p className="mt-2 text-[length:var(--a-text-xs)] text-a-warning-fg">
            Aucune imprimante détectée — vérifiez le pilote sur le poste.
          </p>
        ) : null}
      </div>

      {error ? (
        <p className="mt-2 text-[length:var(--a-text-xs)] text-a-danger-fg" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="mt-2 text-[length:var(--a-text-xs)] text-a-success-fg" role="status">
          {notice}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <AButton
          variant="secondary"
          disabled={busy}
          onClick={() =>
            setRoutes((current) => [...current, { templateId: "", printerName: "" }])
          }
        >
          Ajouter une route
        </AButton>
        <AButton onClick={() => void save()} disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer le routage"}
        </AButton>
      </div>
    </article>
  );
}

function OrderRows({
  order,
  selected,
  onToggle,
  onPrint,
  onBind,
  onEditTemplate,
  templates,
  busy,
}: {
  order: print.OrderDemandOrder;
  selected: boolean;
  onToggle: () => void;
  onPrint: () => void;
  onBind: (productId: string, templateId: string) => void;
  onEditTemplate: (templateId: string) => void;
  templates: print.PrintTemplate[];
  busy: string | null;
}) {
  const intl = useIntlLocale();
  const printable = order.lines.some((line) => !line.printed && line.queued === 0);
  return (
    <>
      <ASoftTr>
        <ASoftTd>
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            aria-label={`Sélectionner la commande ${order.number}`}
          />
        </ASoftTd>
        <ASoftTd className="a-mono font-medium">{order.number}</ASoftTd>
        <ASoftTd>
          <span className="block">{order.customerName ?? "—"}</span>
          {order.customerCode ? (
            <span className="a-mono block text-[length:var(--a-text-xs)] text-a-fg-subtle">
              {order.customerCode}
            </span>
          ) : null}
        </ASoftTd>
        <ASoftTd colSpan={4} className="text-a-fg-subtle">
          {order.pendingLabels}{" "}
          {order.pendingLabels > 1 ? "étiquettes restantes" : "étiquette restante"} · confirmée le{" "}
          {frDateTime(order.confirmedAt, intl)}
        </ASoftTd>
        <ASoftTd colSpan={2}>
          <AButton
            variant="secondary"
            onClick={onPrint}
            disabled={!printable || busy !== null}
          >
            Imprimer la commande
          </AButton>
        </ASoftTd>
      </ASoftTr>
      {order.lines.map((line) => (
        <ASoftTr key={line.id}>
          <ASoftTd> </ASoftTd>
          <ASoftTd className="a-mono text-a-fg-subtle">L{line.lineNo}</ASoftTd>
          <ASoftTd> </ASoftTd>
          <ASoftTd>
            {line.name ?? "—"}
            <span className="a-mono block text-[length:var(--a-text-xs)] text-a-fg-subtle">
              {line.sku ?? line.productId.slice(0, 8)}
            </span>
            {line.suggestedLotCode ? (
              <span className="a-mono block text-[length:var(--a-text-xs)] text-a-fg-subtle">
                {line.suggestedLotCode}
              </span>
            ) : null}
          </ASoftTd>
          <ASoftTd>{line.family ?? "—"}</ASoftTd>
          <ASoftTd className="a-mono a-tabular">
            {line.qty} {line.uom ?? ""}
          </ASoftTd>
          <ASoftTd className="a-tabular">
            {line.copies}
            {line.queued > 0 ? (
              <span className="ml-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                ({line.queued} en file)
              </span>
            ) : null}
          </ASoftTd>
          <ASoftTd>
            {line.templateCode ? (
              <div className="flex flex-wrap items-center gap-2">
                <ABadge tone={line.printed ? "success" : "accent"}>
                  {line.templateCode}
                </ABadge>
                {line.templateId ? (
                  <AButton
                    variant="ghost"
                    onClick={() => onEditTemplate(line.templateId as string)}
                  >
                    Modifier
                  </AButton>
                ) : null}
              </div>
            ) : (
              <div className="min-w-[11rem] space-y-1">
                <ABadge tone="warning">Sans modèle</ABadge>
                <select
                  className={softSelect}
                  value=""
                  disabled={busy !== null}
                  aria-label={`Choisir le modèle de la ligne ${line.lineNo}`}
                  onChange={(event) => {
                    if (event.target.value) {
                      onBind(line.productId, event.target.value);
                    }
                  }}
                >
                  <option value="">Choisir un modèle…</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.code} · {template.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </ASoftTd>
          <ASoftTd className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
            {line.printed ? "Imprimée" : "À imprimer"}
          </ASoftTd>
        </ASoftTr>
      ))}
    </>
  );
}
