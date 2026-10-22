"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AField,
  AFilterBar,
  AForbiddenState,
  AFormSection,
  AInput,
  AListUtilities,
  AOverflowMenu,
  APageBody,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
  ATabs,
  erpListDescription,
} from "@/components/a";
import { DocumentActions } from "@/components/document-actions";
import {
  adjustLot,
  createLot,
  fetchActiveProducts,
  fetchLots,
  fetchWarehouses,
  patchLotStatus,
  type InventoryLot,
  type InventoryWarehouse,
  type ProductOption,
} from "@/lib/inventory";
import { softSelect } from "@/lib/d294-ui";

const STATUS_FILTERS = [
  { id: "all", label: "Tous" },
  { id: "OPEN", label: "Ouverts" },
  { id: "QUARANTINE", label: "Quarantaine" },
  { id: "CLOSED", label: "Clos" },
] as const;

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: InventoryLot[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type FormState = {
  warehouseId: string;
  productId: string;
  lotCode: string;
  dlc: string;
  initialQty: string;
};

function statusTone(
  status: InventoryLot["status"],
): "success" | "warning" | "neutral" {
  if (status === "OPEN") return "success";
  if (status === "QUARANTINE") return "warning";
  return "neutral";
}

function statusLabel(status: InventoryLot["status"]): string {
  if (status === "OPEN") return "Ouvert";
  if (status === "QUARANTINE") return "Quarantaine";
  return "Clos";
}

export default function InventoryLotsPage() {
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<InventoryWarehouse[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [adjustId, setAdjustId] = useState<string | null>(null);
  const [adjustQty, setAdjustQty] = useState("");

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const res = await fetchLots({
      q: q || undefined,
      status: statusFilter,
    });
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      setState({ kind: "error", message: res.message });
      return;
    }
    setState({ kind: "ok", items: res.data.items });
  }, [q, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void (async () => {
      const [wh, pr] = await Promise.all([
        fetchWarehouses(),
        fetchActiveProducts(),
      ]);
      if (wh.ok) setWarehouses(wh.items);
      if (pr.ok) setProducts(pr.items);
    })();
  }, []);

  function openCreate() {
    setFormError(null);
    setForm({
      warehouseId: warehouses[0]?.id ?? "",
      productId: products[0]?.id ?? "",
      lotCode: "",
      dlc: "",
      initialQty: "",
    });
    setDrawerOpen(true);
  }

  async function submitCreate() {
    if (!form) return;
    if (!form.lotCode.trim() || !form.warehouseId || !form.productId) {
      setFormError("Entrepôt, produit et code lot requis.");
      return;
    }
    const initialQty = form.initialQty.trim()
      ? Number(form.initialQty.replace(",", "."))
      : undefined;
    if (
      initialQty != null &&
      (!Number.isFinite(initialQty) || initialQty < 0)
    ) {
      setFormError("Quantité initiale invalide.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await createLot({
      warehouseId: form.warehouseId,
      productId: form.productId,
      lotCode: form.lotCode.trim(),
      dlc: form.dlc.trim() || undefined,
      initialQty,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawerOpen(false);
    void load();
  }

  async function submitAdjust(lotId: string) {
    const qtyDelta = Number(adjustQty.replace(",", "."));
    if (!Number.isFinite(qtyDelta) || qtyDelta === 0) {
      setFormError("Écart non nul requis.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await adjustLot({ lotId, qtyDelta });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setAdjustId(null);
    setAdjustQty("");
    void load();
  }

  async function setStatus(lotId: string, status: string) {
    setBusy(true);
    const res = await patchLotStatus(lotId, status);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    void load();
  }

  return (
    <>
      <AScreenHeader
        kicker="Stock"
        title="Lots"
        description={erpListDescription(
          state.kind === "ok" ? state.items.length : null,
          "DLC fromagerie · ajustement synchro solde SKU",
        )}
        primary={
          <AButton type="button" size="sm" onClick={openCreate}>
            Nouveau lot
          </AButton>
        }
        more={
          <div className="flex flex-wrap items-center gap-2">
            {state.kind === "ok" ? (
              <DocumentActions
                filename="lots"
                rows={state.items.map((l) => ({
                  lot: l.lotCode,
                  entrepot: l.warehouseCode,
                  sku: l.productSku ?? "",
                  produit: l.productName ?? "",
                  stock: l.qtyOnHand,
                  disponible: l.available,
                  dlc: l.dlc ?? "",
                  statut: statusLabel(l.status),
                }))}
                message={{
                  title: "Lots AUTHORITY",
                  lines: state.items
                    .slice(0, 20)
                    .map(
                      (l) =>
                        `${l.lotCode} · ${l.productSku ?? l.productName ?? "—"} · ${statusLabel(l.status)} · DLC ${l.dlc ?? "—"}`,
                    ),
                }}
              />
            ) : null}
            <AOverflowMenu
              items={[
                {
                  id: "inventory",
                  label: "Inventaire",
                  onSelect: () => router.push("/inventory"),
                },
                {
                  id: "certificat",
                  label: "Certificat de salubrité",
                  onSelect: () => router.push("/inventory/certificat-salubrite"),
                },
              ]}
            />
          </div>
        }
      />

      <APageBody>
        <AFilterBar
          search={
            <AInput
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Lot, SKU, produit…"
              aria-label="Recherche"
            />
          }
          filters={
            <ATabs
              ariaLabel="Filtrer par statut"
              value={statusFilter || "all"}
              onValueChange={(id) => setStatusFilter(id)}
              items={STATUS_FILTERS.map((chip) => ({
                id: chip.id,
                label: chip.label,
              }))}
            />
          }
          utilities={<AListUtilities onFilter={() => void load()} />}
        />

        {formError ? (
          <p className="rounded-[10px] bg-a-danger-soft px-3 py-2 text-[13px] text-a-danger-fg">
            {formError}
          </p>
        ) : null}

        {state.kind === "loading" ? (
          <ASkeleton className="h-48 w-full" />
        ) : null}
        {state.kind === "forbidden" ? (
          <AForbiddenState message={state.message} />
        ) : null}
        {state.kind === "error" ? (
          <AErrorState message={state.message} retryable onRetry={() => void load()} />
        ) : null}
        {state.kind === "ok" && state.items.length === 0 ? (
          <AEmptyState
            title="Aucun lot"
            description="Créez un lot avec code + DLC pour les produits trackLot."
          />
        ) : null}

        {state.kind === "ok" && state.items.length > 0 ? (
          <ASoftTable className="min-w-[52rem]">
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>Lot</ASoftTh>
                <ASoftTh>Produit</ASoftTh>
                <ASoftTh>Entrepôt</ASoftTh>
                <ASoftTh numeric>Qté</ASoftTh>
                <ASoftTh>Statut</ASoftTh>
                <ASoftTh>Actions</ASoftTh>
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {state.items.map((lot) => (
                <ASoftTr key={lot.id}>
                  <ASoftTd>
                    <div className="space-y-0.5">
                      <span className="a-mono font-medium">{lot.lotCode}</span>
                      {(lot.packDate || lot.dlc) && (
                        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                          {lot.packDate ? `emb. ${lot.packDate}` : ""}
                          {lot.packDate && lot.dlc ? " · " : ""}
                          {lot.dlc ? `DLC ${lot.dlc}` : ""}
                        </p>
                      )}
                    </div>
                  </ASoftTd>
                  <ASoftTd>
                    <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                      {lot.productSku ?? "—"}
                    </span>
                    <span className="ml-1.5">
                      {lot.productName ?? "Produit"}
                    </span>
                  </ASoftTd>
                  <ASoftTd className="a-mono">{lot.warehouseCode}</ASoftTd>
                  <ASoftTd numeric>
                    {lot.qtyOnHand}
                    <span className="ml-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                      {lot.productUom ?? "kg"}
                    </span>
                  </ASoftTd>
                  <ASoftTd>
                    <ABadge tone={statusTone(lot.status)}>
                      {statusLabel(lot.status)}
                    </ABadge>
                  </ASoftTd>
                  <ASoftTd>
                    <div className="flex flex-wrap gap-1.5">
                      <AButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => {
                          setAdjustId(lot.id);
                          setAdjustQty("");
                          setFormError(null);
                        }}
                      >
                        Ajuster
                      </AButton>
                      {lot.status !== "QUARANTINE" ? (
                        <AButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void setStatus(lot.id, "QUARANTINE")}
                        >
                          Quarantaine
                        </AButton>
                      ) : (
                        <AButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void setStatus(lot.id, "OPEN")}
                        >
                          Rouvrir
                        </AButton>
                      )}
                      {lot.status !== "CLOSED" ? (
                        <AButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void setStatus(lot.id, "CLOSED")}
                        >
                          Clôturer
                        </AButton>
                      ) : null}
                    </div>
                  </ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        ) : null}
      </APageBody>

      <ADrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Nouveau lot"
        description="Code lot + DLC optionnelle · qty initiale synchro solde."
        footer={
          <div className="flex justify-end gap-2">
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setDrawerOpen(false)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void submitCreate()}
            >
              Créer
            </AButton>
          </div>
        }
      >
        {form ? (
          <div className="space-y-5">
            <AFormSection title="Emplacement">
              <AField label="Entrepôt">
                <select
                  className={softSelect}
                  value={form.warehouseId}
                  onChange={(e) =>
                    setForm({ ...form, warehouseId: e.target.value })
                  }
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
                </select>
              </AField>
              <AField label="Produit">
                <select
                  className={softSelect}
                  value={form.productId}
                  onChange={(e) =>
                    setForm({ ...form, productId: e.target.value })
                  }
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
              </AField>
            </AFormSection>

            <AFormSection title="Lot">
              <AField label="Code lot" required>
                <AInput
                  value={form.lotCode}
                  onChange={(e) =>
                    setForm({ ...form, lotCode: e.target.value })
                  }
                  placeholder="LOT-2026-0001"
                />
              </AField>
              <AField label="DLC">
                <AInput
                  type="date"
                  value={form.dlc}
                  onChange={(e) => setForm({ ...form, dlc: e.target.value })}
                />
              </AField>
              <AField label="Quantité initiale (opt.)">
                <AInput
                  value={form.initialQty}
                  onChange={(e) =>
                    setForm({ ...form, initialQty: e.target.value })
                  }
                  placeholder="0"
                />
              </AField>
            </AFormSection>
          </div>
        ) : null}
      </ADrawer>

      <ADrawer
        open={adjustId != null}
        onOpenChange={(open) => {
          if (!open) setAdjustId(null);
        }}
        title="Ajuster le lot"
        description="Écart positif ou négatif — met à jour le solde SKU."
        footer={
          <div className="flex justify-end gap-2">
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setAdjustId(null)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy || !adjustId}
              onClick={() => adjustId && void submitAdjust(adjustId)}
            >
              Valider
            </AButton>
          </div>
        }
      >
        <label className="block space-y-1">
          <span className="text-[12px] text-a-fg-muted">Écart qty</span>
          <AInput
            value={adjustQty}
            onChange={(e) => setAdjustQty(e.target.value)}
            placeholder="+10 ou -2.5"
          />
        </label>
      </ADrawer>
    </>
  );
}
