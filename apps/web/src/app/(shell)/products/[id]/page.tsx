"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import {
  ABadge,
  AButton,
  AContextPanel,
  ADetailGrid,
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
  useAConfirm,
} from "@/components/a";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import {
  FISCAL_OVERRIDE_LABELS,
  LABEL_RULE_LABELS,
  STATUS_LABELS,
  activateProduct,
  archiveProduct,
  deleteProductFiscalOverride,
  fetchProduct,
  fetchProductFiscal,
  fetchRefs,
  updateProduct,
  upsertProductFiscalOverride,
  upsertProductFiscalProfile,
  type FiscalOverrideMode,
  type LabelRule,
  type Product,
  type ProductFiscal,
  type RefValue,
} from "@/lib/products";
import { softSelect } from "@/lib/d294-ui";
import { ProductLabelSection } from "./product-label-section";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; product: Product }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type FormState = {
  name: string;
  typeKey: string;
  uom: string;
  trackLot: boolean;
  perishable: boolean;
  weighAtInvoicing: boolean;
  shelfLifeDays: string;
  productionOffsetDays: string;
  netWeightG: string;
  labelRule: LabelRule;
  storageClassKey: string;
  allergenFlags: string;
};

export default function ProductEditPage() {
  const params = useParams<{ id: string }>();
  const [confirm, confirmElement] = useAConfirm();
  const router = useRouter();
  const id = params?.id ?? "";
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [types, setTypes] = useState<RefValue[]>([]);
  const [uoms, setUoms] = useState<RefValue[]>([]);
  const [storages, setStorages] = useState<RefValue[]>([]);
  const [allergens, setAllergens] = useState<RefValue[]>([]);
  const [fiscal, setFiscal] = useState<ProductFiscal | null>(null);
  const [fiscalError, setFiscalError] = useState<string | null>(null);
  const [fiscalBusy, setFiscalBusy] = useState(false);
  const [defaultVatTaxCodeId, setDefaultVatTaxCodeId] = useState("");
  const [hsCode, setHsCode] = useState("");
  const [fiscalCategory, setFiscalCategory] = useState("");
  const [fiscalNotes, setFiscalNotes] = useState("");
  const [overrideTaxCodeId, setOverrideTaxCodeId] = useState("");
  const [overrideMode, setOverrideMode] = useState<FiscalOverrideMode>("NEVER");
  const [overrideJustification, setOverrideJustification] = useState("");
  const [overrideReference, setOverrideReference] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setState({ kind: "loading" });
    const [res, t, u, s, a, fiscalRes] = await Promise.all([
      fetchProduct(id),
      fetchRefs("product_type"),
      fetchRefs("uom"),
      fetchRefs("storage_class"),
      fetchRefs("allergen"),
      fetchProductFiscal(id),
    ]);
    if (t.ok) setTypes(t.items);
    if (u.ok) setUoms(u.items);
    if (s.ok) setStorages(s.items);
    if (a.ok) setAllergens(a.items);
    if (!res.ok) {
      if (res.status === 403) {
        setState({ kind: "forbidden", message: res.message });
        return;
      }
      setState({ kind: "error", message: res.message });
      return;
    }
    const p = res.data;
    setForm({
      name: p.name,
      typeKey: p.typeKey,
      uom: p.uom,
      trackLot: p.trackLot,
      perishable: p.perishable,
      weighAtInvoicing: p.weighAtInvoicing,
      shelfLifeDays:
        p.shelfLifeDays != null && p.shelfLifeDays > 0
          ? String(p.shelfLifeDays)
          : "",
      productionOffsetDays:
        p.productionOffsetDays != null && p.productionOffsetDays >= 0
          ? String(p.productionOffsetDays)
          : "0",
      netWeightG:
        p.netWeightG != null && p.netWeightG > 0 ? String(p.netWeightG) : "",
      labelRule: p.labelRule ?? "AUTO",
      storageClassKey: p.storageClassKey,
      allergenFlags: p.allergenFlags.join(", "),
    });
    setState({ kind: "ok", product: p });
    if (fiscalRes.ok) {
      applyFiscalState(fiscalRes.data);
    } else {
      setFiscal(null);
      setFiscalError(fiscalRes.message);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSave() {
    if (!form || state.kind !== "ok") return;
    const shelfRaw = form.shelfLifeDays.trim();
    let shelfLifeDays: number | null = null;
    if (shelfRaw) {
      const n = Number(shelfRaw);
      if (!Number.isFinite(n) || n < 1) {
        setFormError("Conservation : entier ≥ 1 (ex. 7, 30, 60) ou vide.");
        return;
      }
      shelfLifeDays = Math.trunc(n);
    }
    const offsetRaw = form.productionOffsetDays.trim();
    let productionOffsetDays: number | null = 0;
    if (offsetRaw !== "") {
      const o = Number(offsetRaw);
      if (!Number.isFinite(o) || o < 0) {
        setFormError(
          "Jours avant emballage : entier ≥ 0 (0 = prod = emballage).",
        );
        return;
      }
      productionOffsetDays = Math.trunc(o);
    }
    const weightRaw = form.netWeightG.trim();
    let netWeightG: number | null = null;
    if (weightRaw) {
      const g = Number(weightRaw);
      if (!Number.isFinite(g) || g < 1) {
        setFormError("Poids net : entier ≥ 1 gramme (ex. 200) ou vide.");
        return;
      }
      netWeightG = Math.trunc(g);
    }
    setBusy(true);
    setFormError(null);
    const allergenList = form.allergenFlags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await updateProduct(state.product.id, {
      name: form.name.trim(),
      typeKey: form.typeKey,
      uom: form.uom,
      trackLot: form.trackLot || shelfLifeDays != null,
      perishable: form.perishable || shelfLifeDays != null,
      weighAtInvoicing: form.weighAtInvoicing,
      shelfLifeDays,
      productionOffsetDays,
      netWeightG,
      labelRule: form.labelRule,
      storageClassKey: form.storageClassKey,
      allergenFlags: allergenList,
      version: state.product.version,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setState({ kind: "ok", product: res.data });
    setForm((f) =>
      f
        ? {
            ...f,
            shelfLifeDays:
              res.data.shelfLifeDays != null
                ? String(res.data.shelfLifeDays)
                : "",
            netWeightG:
              res.data.netWeightG != null ? String(res.data.netWeightG) : "",
            labelRule: res.data.labelRule ?? "AUTO",
          }
        : f,
    );
  }

  async function onActivate() {
    if (state.kind !== "ok") return;
    setBusy(true);
    const res = await activateProduct(state.product.id);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setState({ kind: "ok", product: res.data });
  }

  async function onArchive() {
    if (state.kind !== "ok") return;
    const ok = await confirm({
      risk: "destroy",
      title: "Archiver ce produit ?",
      consequence: "Le produit sera archivé et retiré des listes actives.",
      confirmLabel: "Archiver",
    });
    if (!ok) return;
    setBusy(true);
    const res = await archiveProduct(state.product.id);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    router.push("/products");
  }

  function applyFiscalState(data: ProductFiscal) {
    setFiscal(data);
    setDefaultVatTaxCodeId(data.profile.defaultVatTaxCodeId ?? "");
    setHsCode(data.profile.hsCode ?? "");
    setFiscalCategory(data.profile.fiscalCategory ?? "");
    setFiscalNotes(data.profile.notes ?? "");
    setFiscalError(null);
  }

  async function onSaveFiscalProfile() {
    if (state.kind !== "ok") return;
    setFiscalBusy(true);
    setFiscalError(null);
    const res = await upsertProductFiscalProfile(state.product.id, {
      defaultVatTaxCodeId: defaultVatTaxCodeId || null,
      hsCode: hsCode.trim() || null,
      fiscalCategory: fiscalCategory.trim() || null,
      notes: fiscalNotes.trim() || null,
      version: fiscal?.profile.version ?? 0,
    });
    setFiscalBusy(false);
    if (!res.ok) {
      setFiscalError(res.message);
      return;
    }
    applyFiscalState(res.data);
  }

  async function onSaveFiscalOverride() {
    if (state.kind !== "ok" || !overrideTaxCodeId) return;
    setFiscalBusy(true);
    setFiscalError(null);
    const res = await upsertProductFiscalOverride(state.product.id, {
      taxCodeId: overrideTaxCodeId,
      mode: overrideMode,
      justification: overrideJustification.trim() || null,
      reference: overrideReference.trim() || null,
    });
    setFiscalBusy(false);
    if (!res.ok) {
      setFiscalError(res.message);
      return;
    }
    applyFiscalState(res.data);
    setOverrideJustification("");
    setOverrideReference("");
  }

  async function onDeleteFiscalOverride(taxCodeId: string) {
    if (state.kind !== "ok") return;
    setFiscalBusy(true);
    setFiscalError(null);
    const res = await deleteProductFiscalOverride(state.product.id, taxCodeId);
    setFiscalBusy(false);
    if (!res.ok) {
      setFiscalError(res.message);
      return;
    }
    applyFiscalState(res.data);
  }

  const overflowItems =
    state.kind === "ok"
      ? [
          ...(state.product.status === "DRAFT"
            ? [
                {
                  id: "activate",
                  label: "Activer",
                  onSelect: () => void onActivate(),
                  disabled: busy,
                },
              ]
            : []),
          {
            id: "archive",
            label: "Archiver",
            onSelect: () => void onArchive(),
            disabled: busy,
            danger: true,
          },
        ]
      : [];

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Produits"
        title={
          state.kind === "ok"
            ? `Modifier · ${state.product.sku}`
            : "Modifier le produit"
        }
        description="Catalogue · conservation (jours) pour le certificat de salubrité."
        breadcrumb={
          <Link
            href="/products"
            className="inline-flex items-center gap-1 text-a-accent hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Catalogue
          </Link>
        }
        status={
          state.kind === "ok" ? (
            <ABadge
              tone={
                state.product.status === "ACTIVE"
                  ? "success"
                  : state.product.status === "DRAFT"
                    ? "neutral"
                    : "warning"
              }
            >
              {STATUS_LABELS[state.product.status]}
            </ABadge>
          ) : null
        }
        primary={
          state.kind === "ok" && form ? (
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void onSave()}
            >
              {busy ? "…" : LAYOUT_ACTIONS.save}
            </AButton>
          ) : null
        }
        more={
          overflowItems.length > 0 ? (
            <AOverflowMenu items={overflowItems} />
          ) : null
        }
      />
      <APageBody>
        {state.kind === "loading" ? <ASkeleton className="h-64 w-full" /> : null}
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

        {state.kind === "ok" && form ? (
          <ADetailGrid
            primary={
              <>
              <APageSection title="Identité produit">
                <div className="max-w-xl space-y-4">
            <Field label="Nom" htmlFor="prd-name">
              <AInput
                id="prd-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Type" htmlFor="prd-type">
              <select
                id="prd-type"
                className={softSelect}
                value={form.typeKey}
                onChange={(e) => setForm({ ...form, typeKey: e.target.value })}
              >
                {types.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Unité" htmlFor="prd-uom">
              <select
                id="prd-uom"
                className={softSelect}
                value={form.uom}
                onChange={(e) => setForm({ ...form, uom: e.target.value })}
              >
                {uoms.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Classe de stockage" htmlFor="prd-storage">
              <select
                id="prd-storage"
                className={softSelect}
                value={form.storageClassKey}
                onChange={(e) =>
                  setForm({ ...form, storageClassKey: e.target.value })
                }
              >
                {storages.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Conservation (jours après emballage)"
              htmlFor="prd-shelf"
            >
              <AInput
                id="prd-shelf"
                value={form.shelfLifeDays}
                onChange={(e) => {
                  const shelfLifeDays = e.target.value;
                  const hasDays = shelfLifeDays.trim().length > 0;
                  setForm({
                    ...form,
                    shelfLifeDays,
                    ...(hasDays
                      ? { trackLot: true, perishable: true }
                      : {}),
                  });
                }}
                placeholder="7, 30, 60… (vide = hors certificat)"
                inputMode="numeric"
              />
              <p className="text-[11px] text-a-fg-subtle">
                Sert au certificat de salubrité et au calcul automatique de la
                DLC (emballage + jours).
              </p>
            </Field>
            <Field
              label="Jours avant emballage (date production)"
              htmlFor="prd-offset"
            >
              <AInput
                id="prd-offset"
                value={form.productionOffsetDays}
                onChange={(e) =>
                  setForm({ ...form, productionOffsetDays: e.target.value })
                }
                placeholder="0 = frais · 30 = affiné (modèle Word)"
                inputMode="numeric"
              />
              <p className="text-[11px] text-a-fg-subtle">
                Date production = emballage − ces jours. Ex. emballage 09/09 et
                30 j → production 10/08.
              </p>
            </Field>
            <Field
              label="Poids net d'un conditionnement (g)"
              htmlFor="prd-net-weight"
            >
              <AInput
                id="prd-net-weight"
                value={form.netWeightG}
                onChange={(e) =>
                  setForm({ ...form, netWeightG: e.target.value })
                }
                placeholder="200 pour une burrata 200 g"
                inputMode="numeric"
              />
              <p className="text-[11px] text-a-fg-subtle">
                Imprimé sur l&apos;étiquette (GR 200) et sert au calcul des
                exemplaires : 15 kg ÷ 200 g = 75 étiquettes.
              </p>
            </Field>
            <Field label="Nombre d'étiquettes par ligne" htmlFor="prd-label-rule">
              <select
                id="prd-label-rule"
                className={softSelect}
                value={form.labelRule}
                onChange={(e) =>
                  setForm({ ...form, labelRule: e.target.value as LabelRule })
                }
              >
                {(
                  Object.keys(LABEL_RULE_LABELS) as Array<
                    keyof typeof LABEL_RULE_LABELS
                  >
                ).map((rule) => (
                  <option key={rule} value={rule}>
                    {LABEL_RULE_LABELS[rule]}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-a-fg-subtle">
                Reste modifiable ligne par ligne sur l&apos;écran de
                confirmation avant impression.
              </p>
            </Field>
            <Field label="Allergènes (codes, virgules)" htmlFor="prd-allergens">
              <AInput
                id="prd-allergens"
                value={form.allergenFlags}
                onChange={(e) =>
                  setForm({ ...form, allergenFlags: e.target.value })
                }
                placeholder={allergens.map((a) => a.code).join(", ") || "aucun"}
              />
            </Field>
            <div className="space-y-1.5">
              <ASwitch
                label="Pesée à la facturation"
                checked={form.weighAtInvoicing}
                onCheckedChange={(v) =>
                  setForm({ ...form, weighAtInvoicing: v })
                }
              />
              <p className="text-[11px] text-a-fg-subtle">
                Vendu au poids : la ligne passe par la pesée du cycle de
                commandes. Décoché = vente à l&apos;unité, pas de pesée.
              </p>
            </div>
            <div className="space-y-1.5">
              <ASwitch
                label="Suivi par lot et DLC"
                checked={form.trackLot || form.perishable}
                onCheckedChange={(v) =>
                  setForm({
                    ...form,
                    trackLot: v,
                    perishable: v,
                    ...(v
                      ? {}
                      : { shelfLifeDays: "" }),
                  })
                }
              />
              <p className="text-[11px] text-a-fg-subtle">
                Obligatoire pour le fromage / FEFO : chaque mouvement exige un
                n° de lot. Activé automatiquement si une conservation est
                saisie.
              </p>
            </div>

            {formError ? (
              <p className="text-[13px] text-a-danger" role="alert">
                {formError}
              </p>
            ) : null}
                </div>
              </APageSection>

              <ProductLabelSection
                productId={state.product.id}
                productSku={state.product.sku}
              />

              <APageSection
                title="Fiscalité"
                description="Profil produit et dérogations par code. Les taux restent dans Fiscalité / Préférences — jamais inventés ici. NEVER = exonération justifiée. Pas de taxe fromage / 4386 tant qu’une source légale n’est pas validée."
              >
                {fiscalError ? (
                  <p className="mb-3 text-[length:var(--a-text-sm)] text-a-danger">
                    {fiscalError}
                  </p>
                ) : null}
                {!fiscal ? (
                  <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                    Profil fiscal indisponible.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="TVA par défaut" htmlFor="prd-fiscal-vat">
                        <select
                          id="prd-fiscal-vat"
                          className={softSelect}
                          value={defaultVatTaxCodeId}
                          onChange={(e) =>
                            setDefaultVatTaxCodeId(e.target.value)
                          }
                        >
                          <option value="">
                            Aucune (saisie manuelle à la facture)
                          </option>
                          {fiscal.availableCodes
                            .filter((c) => c.kind === "VAT")
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.code} · {c.label} ({c.status})
                              </option>
                            ))}
                        </select>
                      </Field>
                      <Field label="Code SH / HS" htmlFor="prd-fiscal-hs">
                        <AInput
                          id="prd-fiscal-hs"
                          value={hsCode}
                          onChange={(e) => setHsCode(e.target.value)}
                          placeholder="0406…"
                        />
                      </Field>
                      <Field
                        label="Catégorie fiscale"
                        htmlFor="prd-fiscal-cat"
                      >
                        <AInput
                          id="prd-fiscal-cat"
                          value={fiscalCategory}
                          onChange={(e) => setFiscalCategory(e.target.value)}
                        />
                      </Field>
                      <Field label="Notes" htmlFor="prd-fiscal-notes">
                        <AInput
                          id="prd-fiscal-notes"
                          value={fiscalNotes}
                          onChange={(e) => setFiscalNotes(e.target.value)}
                        />
                      </Field>
                    </div>
                    <AButton
                      type="button"
                      size="sm"
                      disabled={fiscalBusy}
                      onClick={() => void onSaveFiscalProfile()}
                    >
                      Enregistrer le fiscal
                    </AButton>

                    <div>
                      <p className="mb-2 text-[length:var(--a-text-sm)] font-medium">
                        Dérogations par code
                      </p>
                      {fiscal.overrides.length === 0 ? (
                        <p className="mb-3 text-[length:var(--a-text-sm)] text-a-fg-muted">
                          Aucune dérogation — le moteur applique les règles
                          ACTIVE.
                        </p>
                      ) : (
                        <ASoftTable wrapClassName="mb-3">
                          <ASoftThead>
                            <ASoftTr>
                              <ASoftTh>Code</ASoftTh>
                              <ASoftTh>Mode</ASoftTh>
                              <ASoftTh>Justification</ASoftTh>
                              <ASoftTh>Actions</ASoftTh>
                            </ASoftTr>
                          </ASoftThead>
                          <tbody>
                            {fiscal.overrides.map((row) => (
                              <ASoftTr key={row.id}>
                                <ASoftTd>
                                  <span className="a-mono">{row.taxCode}</span>
                                  <span className="text-a-fg-muted">
                                    {" "}
                                    · {row.taxLabel}
                                  </span>
                                </ASoftTd>
                                <ASoftTd>
                                  <ABadge tone="neutral">
                                    {FISCAL_OVERRIDE_LABELS[row.mode]}
                                  </ABadge>
                                </ASoftTd>
                                <ASoftTd>{row.justification ?? "—"}</ASoftTd>
                                <ASoftTd>
                                  <AButton
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={fiscalBusy}
                                    onClick={() =>
                                      void onDeleteFiscalOverride(
                                        row.taxCodeId,
                                      )
                                    }
                                  >
                                    Auto
                                  </AButton>
                                </ASoftTd>
                              </ASoftTr>
                            ))}
                          </tbody>
                        </ASoftTable>
                      )}
                      <div className="grid gap-2 lg:grid-cols-[1fr_10rem_1fr_auto]">
                        <select
                          id="prd-fiscal-override-code"
                          aria-label="Code fiscal de la dérogation"
                          className={softSelect}
                          value={overrideTaxCodeId}
                          onChange={(e) =>
                            setOverrideTaxCodeId(e.target.value)
                          }
                        >
                          <option value="">Code fiscal…</option>
                          {fiscal.availableCodes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} · {c.label} ({c.status})
                            </option>
                          ))}
                        </select>
                        <select
                          id="prd-fiscal-override-mode"
                          aria-label="Mode de la dérogation"
                          className={softSelect}
                          value={overrideMode}
                          onChange={(e) =>
                            setOverrideMode(
                              e.target.value as FiscalOverrideMode,
                            )
                          }
                        >
                          {(
                            Object.keys(
                              FISCAL_OVERRIDE_LABELS,
                            ) as FiscalOverrideMode[]
                          )
                            .filter((m) => m !== "AUTO")
                            .map((m) => (
                              <option key={m} value={m}>
                                {FISCAL_OVERRIDE_LABELS[m]}
                              </option>
                            ))}
                        </select>
                        <AInput
                          id="prd-fiscal-override-just"
                          value={overrideJustification}
                          onChange={(e) =>
                            setOverrideJustification(e.target.value)
                          }
                          placeholder="Justification"
                          aria-label="Justification de la dérogation"
                        />
                        <AButton
                          type="button"
                          size="sm"
                          disabled={fiscalBusy || !overrideTaxCodeId}
                          onClick={() => void onSaveFiscalOverride()}
                        >
                          Appliquer
                        </AButton>
                      </div>
                      <AInput
                        id="prd-fiscal-override-ref"
                        className="mt-2"
                        value={overrideReference}
                        onChange={(e) => setOverrideReference(e.target.value)}
                        placeholder="Référence (décision, certificat…)"
                        aria-label="Référence de la décision"
                      />
                    </div>
                  </div>
                )}
              </APageSection>
              </>
            }
            context={
              <AContextPanel title="Résumé">
                <dl className="space-y-3 text-[13px]">
                  <div>
                    <dt className="text-a-fg-muted">SKU</dt>
                    <dd className="a-mono font-medium text-a-fg">
                      {state.product.sku}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">Statut</dt>
                    <dd className="font-medium text-a-fg">
                      {STATUS_LABELS[state.product.status]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">Unité</dt>
                    <dd className="text-a-fg">{form.uom}</dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">Suivi lot</dt>
                    <dd className="text-a-fg">
                      {form.trackLot || form.perishable ? "Oui" : "Non"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">Pesée facturation</dt>
                    <dd className="text-a-fg">
                      {form.weighAtInvoicing ? "Oui (au poids)" : "Non (à l'unité)"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">TVA par défaut</dt>
                    <dd className="a-mono text-a-fg">
                      {fiscal?.profile.defaultVatCode ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-a-fg-muted">Code SH / HS</dt>
                    <dd className="a-mono text-a-fg">
                      {fiscal?.profile.hsCode ?? "—"}
                    </dd>
                  </div>
                </dl>
              </AContextPanel>
            }
          />
        ) : null}
      </APageBody>
      {confirmElement}
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="text-[length:var(--a-text-sm)] text-a-fg"
      >
        {label}
      </label>
      {children}
    </div>
  );
}
