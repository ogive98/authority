"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  ACombobox,
  AConfirmDialog,
  ADrawer,
  AEmptyState,
  AErrorState,
  AField,
  AFilterBar,
  AForbiddenState,
  AInput,
  AKpiCard,
  APageSection,
  ASkeleton,
  type AComboboxOption,
} from "@/components/a";
import {
  createCrateClientEntry,
  deleteCrateClientEntry,
  fetchCrateBoard,
  fetchCrateClientDetail,
  fetchCrateClients,
  type CrateClientBalance,
  type CrateClientEntry,
} from "@/lib/delivery-crates";
import { fetchCustomers } from "@/lib/customers";

type ListState =
  | { kind: "loading" }
  | { kind: "ok"; items: CrateClientBalance[]; totals: { small: number; large: number } }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type DetailState =
  | { kind: "idle" }
  | { kind: "loading" }
  | {
      kind: "ok";
      customer: { id: string; code: string | null; name: string };
      balance: { small: number; large: number };
      items: CrateClientEntry[];
    }
  | { kind: "error"; message: string };

type Counts = {
  smallDelivered: string;
  smallReturned: string;
  largeDelivered: string;
  largeReturned: string;
};

const EMPTY_COUNTS: Counts = {
  smallDelivered: "0",
  smallReturned: "0",
  largeDelivered: "0",
  largeReturned: "0",
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function searchCustomers(q: string): Promise<AComboboxOption[]> {
  const res = await fetchCustomers(q);
  if (!res.ok) return [];
  return res.data.items.slice(0, 20).map((customer) => ({
    id: customer.id,
    label: `${customer.code} — ${customer.legalName}`,
    hint: customer.nickname ?? undefined,
  }));
}

export function CratesClientsPanel() {
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("");

  const [drawerCustomer, setDrawerCustomer] = useState<
    { id: string; name: string } | null
  >(null);
  const [newOpen, setNewOpen] = useState(false);
  const [detail, setDetail] = useState<DetailState>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [counts, setCounts] = useState<Counts>(EMPTY_COUNTS);
  const [notes, setNotes] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [customerText, setCustomerText] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [employeeId, setEmployeeId] = useState("");
  const [options, setOptions] = useState<AComboboxOption[]>([]);
  const [employees, setEmployees] = useState<
    Array<{ id: string; matricule: string; displayName: string }>
  >([]);

  useEffect(() => {
    void (async () => {
      const res = await fetchCrateBoard();
      if (res.ok) setEmployees(res.data.employees);
    })();
  }, []);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchCrateClients(q);
    if (!res.ok) {
      setState(
        res.status === 403
          ? { kind: "forbidden", message: res.message }
          : { kind: "error", message: res.message },
      );
      return;
    }
    setState({ kind: "ok", items: res.data.items, totals: res.data.totals });
  }, [q]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadDetail = useCallback(async (customerIdValue: string) => {
    setDetail({ kind: "loading" });
    const res = await fetchCrateClientDetail(customerIdValue);
    if (!res.ok) {
      setDetail({ kind: "error", message: res.message });
      return;
    }
    setDetail({
      kind: "ok",
      customer: res.data.customer,
      balance: res.data.balance,
      items: res.data.items,
    });
  }, []);

  const items = state.kind === "ok" ? state.items : [];
  const visible = useMemo(() => {
    if (state.kind !== "ok") return [];
    if (!filter) return state.items;
    return state.items.filter((row) =>
      filter === "small" ? row.smallBalance !== 0 : row.largeBalance !== 0,
    );
  }, [state, filter]);

  function resetForm() {
    setDate(todayIso());
    setCounts(EMPTY_COUNTS);
    setNotes("");
    setFormError(null);
    setCustomerId(null);
    setCustomerText("");
    setEmployeeId("");
  }

  function openDetail(customer: CrateClientBalance) {
    setDrawerCustomer({ id: customer.customerId, name: customer.customerName });
    resetForm();
    void loadDetail(customer.customerId);
  }

  function openNew() {
    resetForm();
    setNewOpen(true);
    setOptions([]);
  }

  async function submitEntry(targetCustomerId: string) {
    setBusy(true);
    setFormError(null);
    const res = await createCrateClientEntry({
      date,
      customerId: targetCustomerId,
      employeeId: employeeId || undefined,
      smallDelivered: Number(counts.smallDelivered) || 0,
      smallReturned: Number(counts.smallReturned) || 0,
      largeDelivered: Number(counts.largeDelivered) || 0,
      largeReturned: Number(counts.largeReturned) || 0,
      notes: notes.trim() || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setCounts(EMPTY_COUNTS);
    setNotes("");
    setEmployeeId("");
    await load();
    if (drawerCustomer) {
      await loadDetail(drawerCustomer.id);
    }
    if (newOpen) {
      setNewOpen(false);
      resetForm();
    }
  }

  async function confirmDelete(idempotencyKey: string) {
    void idempotencyKey;
    if (!deleteId) return;
    const res = await deleteCrateClientEntry(deleteId);
    setDeleteId(null);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    await load();
    if (drawerCustomer) {
      await loadDetail(drawerCustomer.id);
    }
  }

  function exportCsv() {
    const rows = [
      ["Code", "Client", "Solde petit", "Solde grand", "Dernier mouvement"],
      ...visible.map((row) => [
        row.customerCode ?? "",
        row.customerName,
        String(row.smallBalance),
        String(row.largeBalance),
        row.lastEntryDate ?? "",
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";"),
      )
      .join("\r\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "consignes-caisses-clients.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const entryForm = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <AField label="Petit format — livrées">
          <AInput
            type="number"
            min={0}
            value={counts.smallDelivered}
            onChange={(e) =>
              setCounts((prev) => ({ ...prev, smallDelivered: e.target.value }))
            }
          />
        </AField>
        <AField label="Petit format — retournées">
          <AInput
            type="number"
            min={0}
            value={counts.smallReturned}
            onChange={(e) =>
              setCounts((prev) => ({ ...prev, smallReturned: e.target.value }))
            }
          />
        </AField>
        <AField label="Grand format — livrées">
          <AInput
            type="number"
            min={0}
            value={counts.largeDelivered}
            onChange={(e) =>
              setCounts((prev) => ({ ...prev, largeDelivered: e.target.value }))
            }
          />
        </AField>
        <AField label="Grand format — retournées">
          <AInput
            type="number"
            min={0}
            value={counts.largeReturned}
            onChange={(e) =>
              setCounts((prev) => ({ ...prev, largeReturned: e.target.value }))
            }
          />
        </AField>
      </div>
      <AField label="Date">
        <input
          type="date"
          className="a-input a-mono"
          value={date}
          onChange={(e) => setDate(e.target.value || todayIso())}
        />
      </AField>
      <AField label="Livreur (optionnel)">
        <select
          className="a-select"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          aria-label="Livreur ayant déposé ou récupéré les caisses"
        >
          <option value="">Non attribué</option>
          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.matricule} — {employee.displayName}
            </option>
          ))}
        </select>
      </AField>
      <AField label="Note">
        <AInput
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Palette reprise, caisse abîmée…"
        />
      </AField>
      {formError ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {formError}
        </p>
      ) : null}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <AKpiCard
          label="Clients suivis"
          value={String(items.length)}
          delta="consignes caisses"
        />
        <AKpiCard
          label="Solde petit format"
          value={String(state.kind === "ok" ? state.totals.small : 0)}
          delta="caisses chez les clients"
          deltaTone="warning"
        />
        <AKpiCard
          label="Solde grand format"
          value={String(state.kind === "ok" ? state.totals.large : 0)}
          delta="caisses chez les clients"
          deltaTone="warning"
        />
      </div>

      <AFilterBar
        filters={
          <>
            <AInput
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Code ou nom du client…"
              aria-label="Rechercher un client"
            />
            <select
              className="a-select"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filtrer par format en solde"
            >
              <option value="">Tous les soldes</option>
              <option value="small">Petit format en solde</option>
              <option value="large">Grand format en solde</option>
            </select>
          </>
        }
        utilities={
          <AButton type="button" size="sm" onClick={openNew}>
            Nouveau mouvement
          </AButton>
        }
      />

      <APageSection
        title="Consignes caisses par client"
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
              onClick={exportCsv}
              disabled={visible.length === 0}
            >
              Exporter CSV
            </button>
          </div>
        }
        bare
      >
        {state.kind === "loading" ? <ASkeleton className="h-40 w-full" /> : null}
        {state.kind === "forbidden" ? <AForbiddenState message={state.message} /> : null}
        {state.kind === "error" ? (
          <AErrorState message={state.message} retryable onRetry={() => void load()} />
        ) : null}
        {state.kind === "ok" && visible.length === 0 ? (
          <AEmptyState
            title="Aucune consigne suivie"
            description="Enregistrez les caisses livrées et récupérées chez chaque client pour suivre les soldes."
            actionLabel="Nouveau mouvement"
            onAction={openNew}
          />
        ) : null}
        {state.kind === "ok" && visible.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[length:var(--a-text-sm)]">
              <thead className="border-b border-a-border text-[11px] uppercase tracking-wider text-a-fg-subtle">
                <tr>
                  <th className="a-table-cell font-medium">Client</th>
                  <th className="a-table-cell text-right font-medium">Solde petit</th>
                  <th className="a-table-cell text-right font-medium">Solde grand</th>
                  <th className="a-table-cell font-medium">Dernier mouvement</th>
                  <th className="a-table-cell font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.customerId} className="border-b border-a-border/60">
                    <td className="a-table-cell">
                      <span className="a-mono text-[11px] text-a-fg-muted">
                        {row.customerCode}
                      </span>{" "}
                      {row.customerName}
                    </td>
                    <td className="a-mono a-tabular a-table-cell text-right">
                      {row.smallBalance !== 0 ? (
                        <ABadge tone={row.smallBalance > 0 ? "info" : "warning"}>
                          {row.smallBalance}
                        </ABadge>
                      ) : (
                        <span className="text-a-fg-subtle">0</span>
                      )}
                    </td>
                    <td className="a-mono a-tabular a-table-cell text-right">
                      {row.largeBalance !== 0 ? (
                        <ABadge tone={row.largeBalance > 0 ? "info" : "warning"}>
                          {row.largeBalance}
                        </ABadge>
                      ) : (
                        <span className="text-a-fg-subtle">0</span>
                      )}
                    </td>
                    <td className="a-mono a-tabular a-table-cell text-a-fg-muted">
                      {row.lastEntryDate ?? "—"}
                    </td>
                    <td className="a-table-cell">
                      <button
                        type="button"
                        className="text-[length:var(--a-text-sm)] font-medium text-a-accent hover:underline"
                        onClick={() => openDetail(row)}
                      >
                        Mouvements
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </APageSection>

      <ADrawer
        open={drawerCustomer !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDrawerCustomer(null);
            setDetail({ kind: "idle" });
            resetForm();
          }
        }}
        title={drawerCustomer ? `Caisses · ${drawerCustomer.name}` : "Caisses client"}
        description="Solde = caisses livrées − caisses retournées."
      >
        {detail.kind === "loading" ? <ASkeleton className="h-40 w-full" /> : null}
        {detail.kind === "error" ? <AErrorState message={detail.message} /> : null}
        {detail.kind === "ok" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-raised px-3 py-2">
                <p className="text-[11px] uppercase tracking-wider text-a-fg-subtle">
                  Solde petit
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                  {detail.balance.small}
                </p>
              </div>
              <div className="rounded-[var(--a-radius-md)] border border-a-border bg-a-surface-raised px-3 py-2">
                <p className="text-[11px] uppercase tracking-wider text-a-fg-subtle">
                  Solde grand
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-lg)]">
                  {detail.balance.large}
                </p>
              </div>
            </div>

            <div className="space-y-3 rounded-[var(--a-radius-md)] border border-a-border p-3">
              <p className="text-[length:var(--a-text-sm)] font-medium text-a-fg">
                Nouveau mouvement
              </p>
              {entryForm}
              <div className="flex justify-end">
                <AButton
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void submitEntry(detail.customer.id)}
                >
                  {busy ? "Enregistrement…" : "Enregistrer le mouvement"}
                </AButton>
              </div>
            </div>

            <div>
              <p className="mb-2 text-[length:var(--a-text-sm)] font-medium text-a-fg">
                Historique des mouvements
              </p>
              {detail.items.length === 0 ? (
                <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                  Aucun mouvement enregistré.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {detail.items.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--a-radius-md)] border border-a-border bg-a-surface px-3 py-2"
                    >
                      <div>
                        <p className="a-mono text-[12px] text-a-fg">
                          {entry.date} · {entry.smallDelivered} P livrées /{" "}
                          {entry.smallReturned} P retournées · {entry.largeDelivered}{" "}
                          G livrées / {entry.largeReturned} G retournées
                        </p>
                        {entry.employeeName ? (
                          <p className="text-[11px] text-a-fg-muted">
                            Livreur : {entry.employeeName}
                          </p>
                        ) : null}
                        {entry.notes ? (
                          <p className="text-[11px] text-a-fg-muted">{entry.notes}</p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="text-[length:var(--a-text-sm)] text-a-fg-muted hover:text-a-danger-fg"
                        onClick={() => setDeleteId(entry.id)}
                      >
                        Supprimer
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </ADrawer>

      <ADrawer
        open={newOpen}
        onOpenChange={(open) => {
          setNewOpen(open);
          if (!open) resetForm();
        }}
        title="Nouveau mouvement caisses client"
        description="Livraison ou retour de caisses chez un client."
      >
        <div className="space-y-3">
          <ACombobox
            label="Client"
            valueId={customerId}
            displayValue={customerText}
            onDisplayChange={(text) => {
              setCustomerText(text);
              void searchCustomers(text).then(setOptions);
            }}
            onOpen={() => {
              void searchCustomers(customerText).then(setOptions);
            }}
            onSelect={(option) => {
              setCustomerId(option.id);
              setCustomerText(option.label);
            }}
            options={options}
            placeholder="Code ou nom du client…"
          />
          {customerId ? (
            <>
              {entryForm}
              <div className="flex justify-end">
                <AButton
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void submitEntry(customerId)}
                >
                  {busy ? "Enregistrement…" : "Enregistrer"}
                </AButton>
              </div>
            </>
          ) : (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Sélectionnez d&apos;abord le client.
            </p>
          )}
        </div>
      </ADrawer>

      <AConfirmDialog
        open={deleteId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null);
        }}
        risk="destroy"
        title="Supprimer ce mouvement ?"
        consequence="Le solde de consignes du client sera recalculé sans ce mouvement."
        confirmPhrase="SUPPRIMER"
        confirmLabel="Supprimer"
        onConfirm={confirmDelete}
      />
    </div>
  );
}
