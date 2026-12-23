"use client";

import { useEffect, useState } from "react";
import { AButton, AInput, APageSection } from "@/components/a";
import {
  deleteCustomerPrice,
  upsertCustomerPrice,
  type Customer,
} from "@/lib/customers";
import { softSelect } from "@/lib/d294-ui";

export function CustomerPricesSection({
  customer,
  onChanged,
}: {
  customer: Customer;
  onChanged: () => Promise<void>;
}) {
  const [products, setProducts] = useState<
    Array<{ id: string; sku: string; name: string }>
  >([]);
  const [productId, setProductId] = useState("");
  const [priceHt, setPriceHt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/v1/products", { credentials: "include" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          items: Array<{
            id: string;
            sku: string;
            name: string;
            status?: string;
          }>;
        };
        setProducts(
          data.items
            .filter(
              (p) =>
                !p.status || p.status === "ACTIVE" || p.status === "DRAFT",
            )
            .map((p) => ({ id: p.id, sku: p.sku, name: p.name })),
        );
      } catch {
        /* ignore */
      }
    })();
  }, []);

  async function onSave() {
    if (!productId || !priceHt.trim()) return;
    const n = Number(priceHt.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) {
      setError("Prix invalide.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await upsertCustomerPrice(customer.id, {
      productId,
      unitPriceHt: n,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setProductId("");
    setPriceHt("");
    await onChanged();
  }

  async function onDelete(id: string) {
    setBusy(true);
    const res = await deleteCustomerPrice(customer.id, id);
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    await onChanged();
  }

  const prices = customer.prices ?? [];

  return (
    <APageSection title="Tarifs négociés (HT TND)">
      {error ? (
        <p className="mb-2 text-[length:var(--a-text-sm)] text-a-danger">
          {error}
        </p>
      ) : null}
      {prices.length === 0 ? (
        <p className="mb-3 text-[length:var(--a-text-sm)] text-a-fg-muted">
          Aucun tarif agréé.
        </p>
      ) : (
        <ul className="mb-3 space-y-1.5 text-[length:var(--a-text-sm)]">
          {prices.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span className="min-w-0 truncate">
                {p.productSku ?? "SKU"} · {p.productName ?? "—"}
              </span>
              <span className="a-mono a-tabular shrink-0">
                {p.unitPriceHt} {p.currency}
              </span>
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void onDelete(p.productId)}
              >
                Retirer
              </AButton>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-[1fr_7rem_auto]">
        <select
          className={softSelect}
          aria-label="Produit"
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
        >
          <option value="">Produit…</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.sku} · {p.name}
            </option>
          ))}
        </select>
        <AInput
          value={priceHt}
          onChange={(e) => setPriceHt(e.target.value)}
          aria-label="Prix unitaire HT"
          inputMode="decimal"
          placeholder="0.000"
          className="a-mono"
        />
        <AButton
          type="button"
          size="sm"
          disabled={busy || !productId || !priceHt}
          onClick={() => void onSave()}
        >
          Enregistrer
        </AButton>
      </div>
    </APageSection>
  );
}
