"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AFilterBar,
  AForbiddenState,
  AInput,
  AKpiCard,
  APageSection,
  ASkeleton,
} from "@/components/a";
import { fetchEmployees, type HrEmployee } from "@/lib/hr";
import {
  createPpeIssue,
  createPpeItem,
  downloadPpeDischarge,
  fetchPpeIssues,
  fetchPpeItems,
  losePpeIssue,
  patchPpeItem,
  ppeCategoryLabel,
  ppeStatusTone,
  receivePpeStock,
  returnPpeIssue,
  PPE_CATEGORY_LABELS,
  PPE_CONDITION_LABELS,
  PPE_STATUS_LABELS,
  type HrPpeCategory,
  type HrPpeIssue,
  type HrPpeItem,
} from "@/lib/hr-ppe";
import {
  softPanel,
  softSelect,
  softTableWrap,
  softThead,
  softTr,
} from "@/lib/d294-ui";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlNumber } from "@/lib/i18n/format";

type LoadState<T> =
  | { kind: "loading" }
  | { kind: "ok"; items: T[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type DrawerMode =
  | null
  | "item"
  | "edit"
  | "receipt"
  | "issue"
  | "return"
  | "lost";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function money(value: string | null, locale: string): string {
  if (!value) return "—";
  return `${formatIntlNumber(Number(value), locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} TND`;
}

function qty(value: string, locale: string): string {
  return formatIntlNumber(Number(value), locale, {
    maximumFractionDigits: 3,
  });
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
        .join(";"),
    )
    .join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const CATEGORIES = Object.keys(PPE_CATEGORY_LABELS) as HrPpeCategory[];

/** Tenues / EPI — catalogue, stock dédié, remises, décharges et compta. */
export function HrPpePanel() {
  const locale = useIntlLocale();
  const [itemsState, setItemsState] = useState<LoadState<HrPpeItem>>({
    kind: "loading",
  });
  const [issuesState, setIssuesState] = useState<LoadState<HrPpeIssue>>({
    kind: "loading",
  });
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [q, setQ] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [drawer, setDrawer] = useState<DrawerMode>(null);
  const [selectedItem, setSelectedItem] = useState<HrPpeItem | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<HrPpeIssue | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<HrPpeCategory>("CLOTHING");
  const [size, setSize] = useState("");
  const [unit, setUnit] = useState("UNITE");
  const [onHand, setOnHand] = useState("");
  const [minQty, setMinQty] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [active, setActive] = useState(true);

  const [receiptQty, setReceiptQty] = useState("");
  const [receiptDate, setReceiptDate] = useState(today());
  const [receiptRef, setReceiptRef] = useState("");

  const [employeeId, setEmployeeId] = useState("");
  const [issueItemId, setIssueItemId] = useState("");
  const [issueQty, setIssueQty] = useState("1");
  const [issueDate, setIssueDate] = useState(today());
  const [issueCondition, setIssueCondition] = useState("NEW");
  const [issueNotes, setIssueNotes] = useState("");

  const [returnDate, setReturnDate] = useState(today());
  const [returnCondition, setReturnCondition] = useState("GOOD");
  const [lostNotes, setLostNotes] = useState("");

  const load = useCallback(async () => {
    setItemsState({ kind: "loading" });
    setIssuesState({ kind: "loading" });
    const [items, issues, emp] = await Promise.all([
      fetchPpeItems({ q, lowStock: lowStockOnly }),
      fetchPpeIssues({ status: statusFilter || undefined, limit: 200 }),
      fetchEmployees(undefined, "ACTIVE"),
    ]);
    if (emp.ok) setEmployees(emp.data.items);

    if (!items.ok) {
      setItemsState(
        items.status === 403
          ? { kind: "forbidden", message: items.message }
          : { kind: "error", message: items.message },
      );
    } else {
      setItemsState({ kind: "ok", items: items.data.items });
    }
    if (!issues.ok) {
      setIssuesState(
        issues.status === 403
          ? { kind: "forbidden", message: issues.message }
          : { kind: "error", message: issues.message },
      );
    } else {
      setIssuesState({ kind: "ok", items: issues.data.items });
    }
  }, [q, lowStockOnly, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = useMemo(
    () => (itemsState.kind === "ok" ? itemsState.items : []),
    [itemsState],
  );
  const issues = useMemo(
    () => (issuesState.kind === "ok" ? issuesState.items : []),
    [issuesState],
  );
  const activeItems = useMemo(
    () => items.filter((row) => row.active),
    [items],
  );
  const lowStockCount = useMemo(
    () => items.filter((row) => row.lowStock).length,
    [items],
  );
  const issuedCount = useMemo(
    () => issues.filter((row) => row.status === "ISSUED").length,
    [issues],
  );
  const pendingAck = useMemo(
    () => issues.filter((row) => row.status === "ISSUED" && !row.acknowledgedAt),
    [issues],
  );
  const stockValue = useMemo(
    () =>
      items.reduce(
        (sum, row) =>
          sum +
          Number(row.onHand) * (row.unitCost ? Number(row.unitCost) : 0),
        0,
      ),
    [items],
  );

  function resetItemForm() {
    setCode("");
    setName("");
    setCategory("CLOTHING");
    setSize("");
    setUnit("UNITE");
    setOnHand("");
    setMinQty("");
    setUnitCost("");
    setActive(true);
  }

  function openCreateItem() {
    setFormError(null);
    resetItemForm();
    setDrawer("item");
  }

  function openEditItem(item: HrPpeItem) {
    setFormError(null);
    setSelectedItem(item);
    setName(item.name);
    setCategory(item.category as HrPpeCategory);
    setSize(item.size ?? "");
    setUnit(item.unit);
    setMinQty(item.minQty);
    setUnitCost(item.unitCost ?? "");
    setActive(item.active);
    setDrawer("edit");
  }

  function openReceipt(item: HrPpeItem) {
    setFormError(null);
    setSelectedItem(item);
    setReceiptQty("");
    setReceiptDate(today());
    setReceiptRef("");
    setDrawer("receipt");
  }

  function openIssue() {
    setFormError(null);
    setEmployeeId(employees[0]?.id ?? "");
    setIssueItemId(activeItems[0]?.id ?? "");
    setIssueQty("1");
    setIssueDate(today());
    setIssueCondition("NEW");
    setIssueNotes("");
    setDrawer("issue");
  }

  function openReturn(issue: HrPpeIssue) {
    setFormError(null);
    setSelectedIssue(issue);
    setReturnDate(today());
    setReturnCondition("GOOD");
    setDrawer("return");
  }

  function openLost(issue: HrPpeIssue) {
    setFormError(null);
    setSelectedIssue(issue);
    setLostNotes("");
    setDrawer("lost");
  }

  async function onCreateItem() {
    if (!code.trim() || !name.trim()) {
      setFormError("Code et libellé sont requis.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const result = await createPpeItem({
      code: code.trim(),
      name: name.trim(),
      category,
      size: size.trim() || undefined,
      unit: unit.trim() || undefined,
      onHand: onHand ? Number(onHand) : undefined,
      minQty: minQty ? Number(minQty) : undefined,
      unitCost: unitCost ? Number(unitCost) : undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  async function onEditItem() {
    if (!selectedItem) return;
    setBusy(true);
    setFormError(null);
    const result = await patchPpeItem(selectedItem.id, {
      name: name.trim() || undefined,
      category,
      size: size.trim() || undefined,
      unit: unit.trim() || undefined,
      minQty: minQty ? Number(minQty) : undefined,
      unitCost: unitCost ? Number(unitCost) : 0,
      active,
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  async function onReceive() {
    if (!selectedItem) return;
    const quantity = Number(receiptQty);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFormError("Quantité positive requise.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const result = await receivePpeStock(selectedItem.id, {
      quantity,
      receivedAt: receiptDate,
      reference: receiptRef.trim() || undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  async function onCreateIssue() {
    if (!employeeId || !issueItemId) {
      setFormError("Employé et article sont requis.");
      return;
    }
    const quantity = Number(issueQty);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFormError("Quantité positive requise.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const result = await createPpeIssue({
      employeeId,
      itemId: issueItemId,
      quantity,
      issuedAt: issueDate,
      condition: issueCondition,
      notes: issueNotes.trim() || undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  async function onReturn() {
    if (!selectedIssue) return;
    setBusy(true);
    setFormError(null);
    const result = await returnPpeIssue(selectedIssue.id, {
      returnedAt: returnDate,
      condition: returnCondition,
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  async function onLost() {
    if (!selectedIssue) return;
    setBusy(true);
    setFormError(null);
    const result = await losePpeIssue(selectedIssue.id, {
      notes: lostNotes.trim() || undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    setDrawer(null);
    await load();
  }

  async function onDownload(row: HrPpeIssue) {
    setActionError(null);
    const result = await downloadPpeDischarge(row.id);
    if (!result.ok) setActionError(result.message);
  }

  function exportItems() {
    downloadCsv("catalogue-epi.csv", [
      ["Code", "Article", "Catégorie", "Taille", "Unité", "Stock", "Seuil", "Coût unitaire", "Actif"],
      ...items.map((row) => [
        row.code,
        row.name,
        ppeCategoryLabel(row.category),
        row.size ?? "",
        row.unit,
        row.onHand,
        row.minQty,
        row.unitCost ?? "",
        row.active ? "Oui" : "Non",
      ]),
    ]);
  }

  function exportIssues() {
    downloadCsv("remises-epi.csv", [
      ["Date", "Matricule", "Employé", "Article", "Taille", "Quantité", "État", "Statut", "Décharge", "Écriture"],
      ...issues.map((row) => [
        row.issuedAt,
        row.employeeMatricule,
        row.employeeName,
        `${row.itemCode} — ${row.itemName}`,
        row.itemSize ?? "",
        row.quantity,
        PPE_CONDITION_LABELS[row.condition] ?? row.condition,
        PPE_STATUS_LABELS[row.status] ?? row.status,
        row.acknowledgedAt ? `Signée ${row.acknowledgedAt.slice(0, 10)}` : "À signer",
        row.glEntryNumber ?? row.glSkipReason ?? "—",
      ]),
    ]);
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AKpiCard label="Articles actifs" value={String(activeItems.length)} />
        <AKpiCard
          label="Alertes stock"
          value={String(lowStockCount)}
          delta={lowStockCount > 0 ? "à réapprovisionner" : undefined}
          deltaTone={lowStockCount > 0 ? "warning" : "neutral"}
        />
        <AKpiCard
          label="Remises en cours"
          value={String(issuedCount)}
          delta={pendingAck.length > 0 ? `${pendingAck.length} à signer` : undefined}
          deltaTone={pendingAck.length > 0 ? "warning" : "neutral"}
        />
        <AKpiCard label="Valeur du stock" value={money(String(stockValue), locale)} />
      </div>

      {actionError ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {actionError}
        </p>
      ) : null}

      <AFilterBar
        filters={
          <>
            <AInput
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher un article…"
              aria-label="Rechercher un article"
            />
            <select
              className={softSelect}
              value={lowStockOnly ? "1" : ""}
              onChange={(e) => setLowStockOnly(e.target.value === "1")}
              aria-label="Filtrer le stock"
            >
              <option value="">Tout le stock</option>
              <option value="1">Stock bas uniquement</option>
            </select>
            <select
              className={softSelect}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrer les remises"
            >
              <option value="">Tous les statuts</option>
              <option value="ISSUED">Remis</option>
              <option value="RETURNED">Restitué</option>
              <option value="LOST">Perdu</option>
            </select>
          </>
        }
        utilities={
          <div className="flex flex-wrap gap-2">
            <AButton type="button" size="sm" onClick={openCreateItem}>
              Nouvel article
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={activeItems.length === 0}
              onClick={openIssue}
            >
              Nouvelle remise
            </AButton>
          </div>
        }
      />

      <APageSection
        title="Catalogue & stock"
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="text-[length:var(--a-text-sm)] font-medium text-a-fg-muted hover:text-a-fg"
              onClick={() => window.print()}
            >
              Imprimer
            </button>
            <button
              type="button"
              className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
              onClick={exportItems}
              disabled={items.length === 0}
            >
              Exporter CSV
            </button>
          </div>
        }
        bare
      >
        {itemsState.kind === "loading" ? (
          <ASkeleton className="h-40 w-full" />
        ) : null}
        {itemsState.kind === "forbidden" ? (
          <AForbiddenState message={itemsState.message} />
        ) : null}
        {itemsState.kind === "error" ? (
          <AErrorState
            message={itemsState.message}
            retryable
            onRetry={() => void load()}
          />
        ) : null}
        {itemsState.kind === "ok" && items.length === 0 ? (
          <AEmptyState
            title="Aucun article"
            description="Créez bottes, blouses, gants… avec stock, seuil et coût unitaire."
            actionLabel="Nouvel article"
            onAction={openCreateItem}
          />
        ) : null}
        {itemsState.kind === "ok" && items.length > 0 ? (
          <div className={softTableWrap}>
            <table className="w-full min-w-[860px] text-left text-[length:var(--a-text-sm)]">
              <thead className={softThead}>
                <tr>
                  <th className="a-table-cell font-medium">Code</th>
                  <th className="a-table-cell font-medium">Article</th>
                  <th className="a-table-cell font-medium">Catégorie</th>
                  <th className="a-table-cell font-medium">Taille</th>
                  <th className="a-table-cell font-medium">Stock</th>
                  <th className="a-table-cell font-medium">Seuil</th>
                  <th className="a-table-cell font-medium">Coût</th>
                  <th className="a-table-cell font-medium">Valeur</th>
                  <th className="a-table-cell font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id} className={softTr}>
                    <td className="a-mono a-table-cell">{row.code}</td>
                    <td className="a-table-cell">
                      {row.name}
                      {!row.active ? (
                        <span className="ml-2 text-a-fg-subtle">(inactif)</span>
                      ) : null}
                    </td>
                    <td className="a-table-cell text-a-fg-muted">
                      {ppeCategoryLabel(row.category)}
                    </td>
                    <td className="a-mono a-table-cell">{row.size ?? "—"}</td>
                    <td className="a-mono a-tabular a-table-cell">
                      {qty(row.onHand, locale)} {row.unit}
                      {row.lowStock ? (
                        <ABadge tone="warning" className="ml-2">
                          Stock bas
                        </ABadge>
                      ) : null}
                    </td>
                    <td className="a-mono a-tabular a-table-cell">
                      {qty(row.minQty, locale)}
                    </td>
                    <td className="a-mono a-tabular a-table-cell">
                      {money(row.unitCost, locale)}
                    </td>
                    <td className="a-mono a-tabular a-table-cell">
                      {row.unitCost
                        ? money(
                            String(
                              Number(row.onHand) * Number(row.unitCost),
                            ),
                            locale,
                          )
                        : "—"}
                    </td>
                    <td className="a-table-cell">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
                          onClick={() => openReceipt(row)}
                        >
                          Réappro.
                        </button>
                        <button
                          type="button"
                          className="text-[length:var(--a-text-sm)] font-medium text-a-fg-muted hover:text-a-fg"
                          onClick={() => openEditItem(row)}
                        >
                          Modifier
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </APageSection>

      <APageSection
        title="Remises & décharges"
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="text-[length:var(--a-text-sm)] font-medium text-a-fg-muted hover:text-a-fg"
              onClick={() => window.print()}
            >
              Imprimer
            </button>
            <button
              type="button"
              className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
              onClick={exportIssues}
              disabled={issues.length === 0}
            >
              Exporter CSV
            </button>
          </div>
        }
        bare
      >
        {issuesState.kind === "loading" ? (
          <ASkeleton className="h-40 w-full" />
        ) : null}
        {issuesState.kind === "forbidden" ? (
          <AForbiddenState message={issuesState.message} />
        ) : null}
        {issuesState.kind === "error" ? (
          <AErrorState
            message={issuesState.message}
            retryable
            onRetry={() => void load()}
          />
        ) : null}
        {issuesState.kind === "ok" && issues.length === 0 ? (
          <AEmptyState
            title="Aucune remise"
            description="Remettez bottes, blouses ou EPI : le stock sort et l’écriture 6063/31 est générée si un coût existe."
            actionLabel="Nouvelle remise"
            onAction={openIssue}
          />
        ) : null}
        {issuesState.kind === "ok" && issues.length > 0 ? (
          <div className={softTableWrap}>
            <table className="w-full min-w-[1040px] text-left text-[length:var(--a-text-sm)]">
              <thead className={softThead}>
                <tr>
                  <th className="a-table-cell font-medium">Date</th>
                  <th className="a-table-cell font-medium">Salarié</th>
                  <th className="a-table-cell font-medium">Article</th>
                  <th className="a-table-cell font-medium">Qté</th>
                  <th className="a-table-cell font-medium">État</th>
                  <th className="a-table-cell font-medium">Statut</th>
                  <th className="a-table-cell font-medium">Décharge</th>
                  <th className="a-table-cell font-medium">Comptabilité</th>
                  <th className="a-table-cell font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((row) => (
                  <tr key={row.id} className={softTr}>
                    <td className="a-mono a-tabular a-table-cell">
                      {row.issuedAt}
                    </td>
                    <td className="a-table-cell">
                      {row.employeeMatricule} · {row.employeeName}
                    </td>
                    <td className="a-table-cell">
                      <span className="a-mono">{row.itemCode}</span>
                      {row.itemSize ? ` (${row.itemSize})` : ""} — {row.itemName}
                    </td>
                    <td className="a-mono a-tabular a-table-cell">
                      {qty(row.quantity, locale)} {row.unit}
                    </td>
                    <td className="a-table-cell text-a-fg-muted">
                      {PPE_CONDITION_LABELS[row.condition] ?? row.condition}
                    </td>
                    <td className="a-table-cell">
                      <ABadge tone={ppeStatusTone(row.status)}>
                        {PPE_STATUS_LABELS[row.status] ?? row.status}
                      </ABadge>
                    </td>
                    <td className="a-table-cell text-a-fg-muted">
                      {row.acknowledgedAt
                        ? `Signée ${row.acknowledgedAt.slice(0, 10)}`
                        : "À signer"}
                    </td>
                    <td className="a-table-cell text-a-fg-muted">
                      {row.glEntryNumber ? (
                        <span className="a-mono">{row.glEntryNumber}</span>
                      ) : (
                        row.glSkipReason ?? "—"
                      )}
                    </td>
                    <td className="a-table-cell">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
                          onClick={() => void onDownload(row)}
                        >
                          Décharge PDF
                        </button>
                        {row.status === "ISSUED" ? (
                          <>
                            <button
                              type="button"
                              className="text-[length:var(--a-text-sm)] font-medium text-a-fg-muted hover:text-a-fg"
                              onClick={() => openReturn(row)}
                            >
                              Retour
                            </button>
                            <button
                              type="button"
                              className="text-[length:var(--a-text-sm)] font-medium text-a-danger-fg hover:underline"
                              onClick={() => openLost(row)}
                            >
                              Perdu
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </APageSection>

      <ADrawer
        open={drawer === "item" || drawer === "edit"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title={drawer === "edit" ? "Modifier l’article" : "Nouvel article EPI"}
        description="Stock dédié. Sans coût unitaire, la sortie reste quantitative (aucune écriture inventée)."
      >
        <div className={`${softPanel} space-y-3`}>
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          {drawer === "item" ? (
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Code
              </span>
              <AInput
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="BOTTE-42"
              />
            </label>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Libellé
            </span>
            <AInput
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Bottes de sécurité"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Catégorie
            </span>
            <select
              className={softSelect}
              value={category}
              onChange={(e) => setCategory(e.target.value as HrPpeCategory)}
            >
              {CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {PPE_CATEGORY_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Taille
              </span>
              <AInput
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="42 / M / L"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Unité
              </span>
              <AInput
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="PAIRE / UNITE"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Seuil d’alerte
              </span>
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Coût unitaire TND
              </span>
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
              />
            </label>
            {drawer === "item" ? (
              <label className="block space-y-1.5">
                <span className="text-[length:var(--a-text-sm)] font-medium">
                  Stock initial
                </span>
                <AInput
                  type="number"
                  min={0}
                  step="0.001"
                  value={onHand}
                  onChange={(e) => setOnHand(e.target.value)}
                />
              </label>
            ) : (
              <label className="flex items-center gap-2 pt-6 text-[length:var(--a-text-sm)]">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Article actif
              </label>
            )}
          </div>
          <AButton
            type="button"
            disabled={busy}
            onClick={() => void (drawer === "edit" ? onEditItem() : onCreateItem())}
          >
            {busy ? "Enregistrement…" : "Enregistrer"}
          </AButton>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "receipt"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Réapprovisionner"
        description={
          selectedItem
            ? `${selectedItem.code} — ${selectedItem.name} (stock ${qty(selectedItem.onHand, locale)} ${selectedItem.unit})`
            : undefined
        }
      >
        <div className={`${softPanel} space-y-3`}>
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Quantité reçue
            </span>
            <AInput
              type="number"
              min={0.001}
              step="0.001"
              value={receiptQty}
              onChange={(e) => setReceiptQty(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Date de réception
            </span>
            <AInput
              type="date"
              value={receiptDate}
              onChange={(e) => setReceiptDate(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Référence bon / facture
            </span>
            <AInput
              value={receiptRef}
              onChange={(e) => setReceiptRef(e.target.value)}
              placeholder="BL-2026-001"
            />
          </label>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Réception quantitative : l’achat se comptabilise via la facture
            fournisseur, pas ici.
          </p>
          <AButton type="button" disabled={busy} onClick={() => void onReceive()}>
            {busy ? "Enregistrement…" : "Valider la réception"}
          </AButton>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "issue"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Nouvelle remise"
        description="Sortie de stock + écriture OD (6063 / 31) si le coût unitaire est renseigné."
      >
        <div className={`${softPanel} space-y-3`}>
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Employé
            </span>
            <select
              className={softSelect}
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="">—</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.matricule} · {e.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Article
            </span>
            <select
              className={softSelect}
              value={issueItemId}
              onChange={(e) => setIssueItemId(e.target.value)}
            >
              <option value="">—</option>
              {activeItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} — {item.name}
                  {item.size ? ` (${item.size})` : ""} · stock {qty(item.onHand, locale)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Quantité
              </span>
              <AInput
                type="number"
                min={0.001}
                step="0.001"
                value={issueQty}
                onChange={(e) => setIssueQty(e.target.value)}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                Date de remise
              </span>
              <AInput
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[length:var(--a-text-sm)] font-medium">
                État
              </span>
              <select
                className={softSelect}
                value={issueCondition}
                onChange={(e) => setIssueCondition(e.target.value)}
              >
                <option value="NEW">Neuf</option>
                <option value="GOOD">Bon état</option>
                <option value="WORN">Usagé</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Note
            </span>
            <AInput
              value={issueNotes}
              onChange={(e) => setIssueNotes(e.target.value)}
              placeholder="Optionnel"
            />
          </label>
          <AButton
            type="button"
            disabled={busy}
            onClick={() => void onCreateIssue()}
          >
            {busy ? "Enregistrement…" : "Remettre l’équipement"}
          </AButton>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "return"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Retour d’équipement"
        description={
          selectedIssue
            ? `${selectedIssue.itemCode} — ${selectedIssue.employeeName}`
            : undefined
        }
      >
        <div className={`${softPanel} space-y-3`}>
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Date de retour
            </span>
            <AInput
              type="date"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              État au retour
            </span>
            <select
              className={softSelect}
              value={returnCondition}
              onChange={(e) => setReturnCondition(e.target.value)}
            >
              <option value="NEW">Neuf</option>
              <option value="GOOD">Bon état</option>
              <option value="WORN">Usagé</option>
            </select>
          </label>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Le stock est réintégré et l’écriture initiale est extournée.
          </p>
          <AButton type="button" disabled={busy} onClick={() => void onReturn()}>
            {busy ? "Enregistrement…" : "Confirmer le retour"}
          </AButton>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "lost"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Équipement perdu"
        description={
          selectedIssue
            ? `${selectedIssue.itemCode} — ${selectedIssue.employeeName}`
            : undefined
        }
      >
        <div className={`${softPanel} space-y-3`}>
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[length:var(--a-text-sm)] font-medium">
              Note
            </span>
            <AInput
              value={lostNotes}
              onChange={(e) => setLostNotes(e.target.value)}
              placeholder="Circonstances (optionnel)"
            />
          </label>
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            La charge reste comptabilisée ; le stock n’est pas réintégré.
          </p>
          <AButton
            type="button"
            variant="danger"
            disabled={busy}
            onClick={() => void onLost()}
          >
            {busy ? "Enregistrement…" : "Marquer comme perdu"}
          </AButton>
        </div>
      </ADrawer>
    </>
  );
}
