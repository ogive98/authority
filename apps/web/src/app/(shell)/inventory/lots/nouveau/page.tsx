"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AButton,
  AConfirmDialog,
  AErrorState,
  AField,
  AFormSection,
  AInput,
  AOverflowMenu,
  APageBody,
  AScreenHeader,
  ASkeleton,
  AStatusBanner,
} from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDecimal } from "@/lib/i18n/format";
import { useUiT } from "@/lib/i18n/route-labels";
import {
  createLot,
  fetchActiveProducts,
  fetchWarehouses,
  type InventoryWarehouse,
  type ProductOption,
} from "@/lib/inventory";
import { softSelect } from "@/lib/d294-ui";

const DRAFT_KEY = "authority.lot-draft.v1";

type FormState = {
  warehouseId: string;
  productId: string;
  lotCode: string;
  dlc: string;
  initialQty: string;
};

const EMPTY_FORM: FormState = {
  warehouseId: "",
  productId: "",
  lotCode: "",
  dlc: "",
  initialQty: "",
};

type FieldErrors = Partial<Record<keyof FormState, string>>;

type OptionsState =
  | { kind: "loading" }
  | { kind: "ok"; warehouses: InventoryWarehouse[]; products: ProductOption[] }
  | { kind: "error"; message: string };

function fieldHint(error: string | undefined, hint: string) {
  return error ? (
    <span className="text-[color:var(--danger-fg)]">{error}</span>
  ) : (
    hint
  );
}

export default function InventoryLotCreatePage() {
  const router = useRouter();
  const locale = useIntlLocale();
  const { t } = useUiT();
  const lotCodeRef = useRef<HTMLInputElement>(null);

  const [options, setOptions] = useState<OptionsState>({ kind: "loading" });
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [dirty, setDirty] = useState(false);
  const [restored, setRestored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  const loadOptions = useCallback(async () => {
    setOptions({ kind: "loading" });
    const [wh, pr] = await Promise.all([
      fetchWarehouses(),
      fetchActiveProducts(),
    ]);
    if (!wh.ok) {
      setOptions({ kind: "error", message: wh.message });
      return;
    }
    if (!pr.ok) {
      setOptions({ kind: "error", message: pr.message });
      return;
    }
    setOptions({ kind: "ok", warehouses: wh.items, products: pr.items });
  }, []);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as Partial<FormState>;
      setForm({ ...EMPTY_FORM, ...draft });
      setDirty(true);
      setRestored(true);
    } catch {
      window.localStorage.removeItem(DRAFT_KEY);
    }
  }, []);

  useEffect(() => {
    if (options.kind !== "ok") return;
    setForm((prev) => ({
      ...prev,
      warehouseId: prev.warehouseId || (options.warehouses[0]?.id ?? ""),
      productId: prev.productId || (options.products[0]?.id ?? ""),
    }));
  }, [options]);

  useEffect(() => {
    if (!dirty) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      /* stockage local indisponible : la saisie reste en mémoire */
    }
  }, [form, dirty]);

  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
    setDirty(true);
    setRestored(false);
  }

  const products = options.kind === "ok" ? options.products : [];
  const selectedProduct = products.find((p) => p.id === form.productId);
  const uom = selectedProduct?.uom ?? "kg";
  const parsedQty = form.initialQty.trim()
    ? Number(form.initialQty.replace(",", "."))
    : 0;

  const submit = useCallback(async () => {
    const next: FieldErrors = {};
    if (!form.warehouseId) next.warehouseId = "Choisissez un entrepôt.";
    if (!form.productId) next.productId = "Choisissez un produit.";
    if (!form.lotCode.trim()) next.lotCode = "Le code lot est obligatoire.";
    const qty = form.initialQty.trim()
      ? Number(form.initialQty.replace(",", "."))
      : undefined;
    if (qty != null && (!Number.isFinite(qty) || qty < 0)) {
      next.initialQty = "Saisissez une quantité positive ou nulle.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) {
      if (next.lotCode) lotCodeRef.current?.focus();
      return;
    }
    setBusy(true);
    setSubmitError(null);
    const res = await createLot({
      warehouseId: form.warehouseId,
      productId: form.productId,
      lotCode: form.lotCode.trim(),
      dlc: form.dlc.trim() || undefined,
      initialQty: qty,
    });
    setBusy(false);
    if (!res.ok) {
      if (res.code === "INV.LOT_DUP") {
        setErrors({
          lotCode: "Ce code lot existe déjà pour ce produit et cet entrepôt.",
        });
        lotCodeRef.current?.focus();
        return;
      }
      setSubmitError(res.message);
      return;
    }
    window.localStorage.removeItem(DRAFT_KEY);
    setDirty(false);
    router.push(`/inventory/lots/${res.data.id}`);
  }, [form, router]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!busy) void submit();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [submit, busy]);

  function leave() {
    if (dirty) {
      setLeaveTo("/inventory/lots");
      return;
    }
    router.push("/inventory/lots");
  }

  function discardDraft() {
    window.localStorage.removeItem(DRAFT_KEY);
    setForm({
      ...EMPTY_FORM,
      warehouseId:
        options.kind === "ok" ? (options.warehouses[0]?.id ?? "") : "",
      productId: options.kind === "ok" ? (options.products[0]?.id ?? "") : "",
    });
    setErrors({});
    setDirty(false);
    setRestored(false);
  }

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        compact
        sticky
        title="Nouveau lot"
        more={
          <AOverflowMenu
            items={[
              {
                id: "list",
                label: t("Retour à la liste"),
                onSelect: leave,
              },
            ]}
          />
        }
      />

      <APageBody className="flex-1">
        {restored ? (
          <AStatusBanner
            tone="info"
            title="Brouillon restauré"
            description="La saisie inachevée de ce poste a été rechargée."
          >
            <div className="pt-2">
              <AButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={discardDraft}
              >
                Repartir de zéro
              </AButton>
            </div>
          </AStatusBanner>
        ) : null}

        {submitError ? (
          <AStatusBanner
            tone="danger"
            title="Le lot n’a pas été créé"
            description={submitError}
          />
        ) : null}

        {options.kind === "error" ? (
          <AErrorState
            message={options.message}
            retryable
            onRetry={() => void loadOptions()}
          />
        ) : null}

        {options.kind === "loading" ? (
          <div className="grid gap-5 md:grid-cols-2" aria-busy="true">
            <ASkeleton className="h-32 w-full" />
            <ASkeleton className="h-44 w-full" />
          </div>
        ) : null}

        {options.kind === "ok" ? (
          <div className="grid gap-5 md:grid-cols-2">
            <AFormSection
              title="1. Emplacement"
              description="Où le lot est stocké et quel produit il porte."
            >
              <AField
                label="Entrepôt"
                required
                htmlFor="lot-warehouse"
                hint={fieldHint(errors.warehouseId, "Emplacement de stockage du lot.")}
              >
                <select
                  id="lot-warehouse"
                  className={softSelect}
                  value={form.warehouseId}
                  aria-invalid={errors.warehouseId ? true : undefined}
                  onChange={(e) => update("warehouseId", e.target.value)}
                >
                  {options.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
                </select>
              </AField>
              <AField
                label="Produit"
                required
                htmlFor="lot-product"
                hint={fieldHint(errors.productId, "Produit porté par le lot.")}
              >
                <select
                  id="lot-product"
                  className={softSelect}
                  value={form.productId}
                  aria-invalid={errors.productId ? true : undefined}
                  onChange={(e) => update("productId", e.target.value)}
                >
                  {options.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
              </AField>
            </AFormSection>

            <AFormSection
              title="2. Lot"
              description="Identifiant du lot, échéance et quantité de départ."
            >
              <AField
                label="Code lot"
                required
                htmlFor="lot-code"
                hint={fieldHint(errors.lotCode, "Unique pour ce produit et cet entrepôt.")}
              >
                <AInput
                  id="lot-code"
                  ref={lotCodeRef}
                  value={form.lotCode}
                  onChange={(e) => update("lotCode", e.target.value)}
                  placeholder="LOT-2026-0001"
                  aria-invalid={errors.lotCode ? true : undefined}
                  autoComplete="off"
                />
              </AField>
              <AField
                label="DLC"
                htmlFor="lot-dlc"
                hint="Date limite de consommation — laissée vide si non applicable."
              >
                <AInput
                  id="lot-dlc"
                  type="date"
                  value={form.dlc}
                  onChange={(e) => update("dlc", e.target.value)}
                />
              </AField>
              <AField
                label="Quantité initiale"
                htmlFor="lot-qty"
                hint={fieldHint(
                  errors.initialQty,
                  `En ${uom}. Une entrée de stock est créée si la quantité est non nulle.`,
                )}
              >
                <AInput
                  id="lot-qty"
                  value={form.initialQty}
                  onChange={(e) => update("initialQty", e.target.value)}
                  placeholder="0"
                  inputMode="decimal"
                  aria-invalid={errors.initialQty ? true : undefined}
                />
              </AField>
            </AFormSection>
          </div>
        ) : null}
      </APageBody>

      <div data-constitution="" className="a-form-actions sticky bottom-0">
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
          {dirty
            ? t("Brouillon enregistré localement · lot non créé")
            : t("Aucune saisie en cours")}
          {Number.isFinite(parsedQty) && parsedQty > 0
            ? ` · ${t("Quantité initiale")} : ${formatIntlDecimal(parsedQty, locale)} ${uom}`
            : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <AButton type="button" size="sm" variant="ghost" onClick={leave}>
            Annuler
          </AButton>
          <AButton
            type="button"
            size="sm"
            loading={busy}
            disabled={options.kind !== "ok"}
            onClick={() => void submit()}
          >
            Créer le lot
          </AButton>
        </div>
      </div>

      <AConfirmDialog
        open={leaveTo != null}
        onOpenChange={(open) => {
          if (!open) setLeaveTo(null);
        }}
        risk="generic"
        title="Quitter sans créer le lot ?"
        consequence="La saisie reste en brouillon local sur ce poste ; aucun lot ne sera créé."
        confirmLabel="Quitter"
        onConfirm={() => {
          if (leaveTo) router.push(leaveTo);
        }}
      />
    </div>
  );
}