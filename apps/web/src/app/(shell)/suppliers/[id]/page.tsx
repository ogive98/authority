"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchProducts, type Product } from "@/lib/products";
import { fetchTaxCodes, type TaxCode } from "@/lib/tax";
import { SupplierPriceFields } from "./supplier-price-form";
import {
  addSupplierProduct,
  addSupplierPrice,
  fetchSupplierProducts,
  updateSupplierProduct,
  type SupplierProduct,
  type SupplierPriceInput,
} from "@/lib/suppliers";
import {
  ABadge,
  AButton,
  ADrawer,
  AErrorState,
  AForbiddenState,
  AInput,
  AOverflowMenu,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
  ASwitch,
  type AOverflowItem,
} from "@/components/a";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import { softPanel, softSelect } from "@/lib/d294-ui";
import {
  SUPPLIER_CATEGORY_LABELS,
  SUPPLIER_STATUS_LABELS,
  addSupplierContact,
  fetchSupplierSummary,
  fetchSupplierTimeline,
  setSupplierHold,
  updateSupplier,
  type Supplier,
  type SupplierCategory,
  type SupplierStatus,
  type SupplierSummary,
  type SupplierTimelineItem,
} from "@/lib/suppliers";

type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: SupplierSummary; timeline: SupplierTimelineItem[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type EditForm = {
  legalName: string;
  taxId: string;
  category: SupplierCategory;
  leadTimeDays: string;
  moqDefault: string;
  preferred: boolean;
  paymentTerms: string;
  bankName: string;
  rib: string;
  iban: string;
  notes: string;
  status: SupplierStatus;
};

const CATEGORIES = Object.keys(SUPPLIER_CATEGORY_LABELS) as SupplierCategory[];
const STATUSES = Object.keys(SUPPLIER_STATUS_LABELS) as SupplierStatus[];

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
        {label}
      </span>
      {children}
    </label>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 py-2">
      <dt className="w-40 shrink-0 text-[length:var(--a-text-xs)] text-a-fg-muted">
        {label}
      </dt>
      <dd className="min-w-0 flex-1 text-[length:var(--a-text-sm)] text-a-fg">
        {value}
      </dd>
    </div>
  );
}

export default function SupplierDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactForm, setContactForm] = useState({
    name: "",
    phone: "",
    whatsapp: "",
    email: "",
    role: "",
    isPrimary: false,
  });
  const [contactError, setContactError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setState({ kind: "loading" });
    const [summaryRes, timelineRes] = await Promise.all([
      fetchSupplierSummary(id),
      fetchSupplierTimeline(id, { limit: 20 }),
    ]);
    if (!summaryRes.ok) {
      if (summaryRes.status === 403) {
        setState({ kind: "forbidden", message: summaryRes.message });
        return;
      }
      setState({ kind: "error", message: summaryRes.message });
      return;
    }
    setState({
      kind: "ok",
      data: summaryRes.data,
      timeline: timelineRes.ok ? timelineRes.data.items : [],
    });
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  function openEdit(data: Supplier) {
    setEditError(null);
    setEditForm({
      legalName: data.legalName,
      taxId: data.taxId ?? "",
      category: data.category,
      leadTimeDays: data.leadTimeDays != null ? String(data.leadTimeDays) : "",
      moqDefault: data.moqDefault ?? "",
      preferred: data.preferred,
      paymentTerms: data.paymentTerms ?? "",
      bankName: data.bankName ?? "",
      rib: data.rib ?? "",
      iban: data.iban ?? "",
      notes: data.notes ?? "",
      status: data.status,
    });
    setEditOpen(true);
  }

  async function onSaveEdit() {
    if (state.kind !== "ok" || !editForm) return;
    setBusy(true);
    setEditError(null);
    try {
      const lead = editForm.leadTimeDays.trim();
      const moq = editForm.moqDefault.trim();
      const res = await updateSupplier(state.data.supplier.id, {
        version: state.data.supplier.version,
        legalName: editForm.legalName.trim(),
        taxId: editForm.taxId.trim() || null,
        category: editForm.category,
        leadTimeDays: lead === "" ? null : Number(lead),
        moqDefault: moq === "" ? null : Number(moq),
        preferred: editForm.preferred,
        paymentTerms: editForm.paymentTerms.trim() || null,
        bankName: editForm.bankName.trim() || null,
        rib: editForm.rib.trim() || null,
        iban: editForm.iban.trim() || null,
        notes: editForm.notes.trim() || null,
        status: editForm.status,
      });
      if (!res.ok) {
        setEditError(res.message);
        return;
      }
      setEditOpen(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onToggleHold() {
    if (state.kind !== "ok") return;
    setBusy(true);
    setActionError(null);
    try {
      const next = !state.data.supplier.qualityHold;
      const res = await setSupplierHold(state.data.supplier.id, {
        version: state.data.supplier.version,
        qualityHold: next,
        setOnHoldStatus: next,
      });
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onAddContact() {
    if (state.kind !== "ok") return;
    setBusy(true);
    setContactError(null);
    try {
      const res = await addSupplierContact(state.data.supplier.id, {
        name: contactForm.name.trim(),
        phone: contactForm.phone.trim() || undefined,
        whatsapp: contactForm.whatsapp.trim() || undefined,
        email: contactForm.email.trim() || undefined,
        role: contactForm.role.trim() || undefined,
        isPrimary: contactForm.isPrimary,
      });
      if (!res.ok) {
        setContactError(res.message);
        return;
      }
      setContactOpen(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (state.kind === "loading") {
    return (
      <div data-constitution="" className="flex min-h-full flex-col">
        <AScreenHeader kicker="Fournisseurs" title="Fiche" />
        <APageBody>
          <ASkeleton className="h-40 w-full" />
        </APageBody>
      </div>
    );
  }
  if (state.kind === "forbidden") {
    return (
      <div data-constitution="" className="flex min-h-full flex-col">
        <AScreenHeader kicker="Fournisseurs" title="Fiche" />
        <APageBody>
          <AForbiddenState message={state.message} />
        </APageBody>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div data-constitution="" className="flex min-h-full flex-col">
        <AScreenHeader kicker="Fournisseurs" title="Fiche" />
        <APageBody>
          <AErrorState message={state.message} />
        </APageBody>
      </div>
    );
  }

  const summary = state.data;
  const data = summary.supplier;
  const timeline = state.timeline;
  const overflow: AOverflowItem[] = [
    {
      id: "hold",
      label: data.qualityHold ? "Lever hold qualité" : "Hold qualité",
      onSelect: () => void onToggleHold(),
      disabled: busy,
    },
    {
      id: "ap",
      label: "Factures fournisseurs",
      onSelect: () => {
        window.location.href = `/finance/ap-bills?supplierId=${data.id}`;
      },
    },
  ];

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Fournisseurs"
        title={data.legalName}
        description={`${data.code} · ${SUPPLIER_CATEGORY_LABELS[data.category]} · hub AP`}
        breadcrumb={
          <Link
            href="/suppliers"
            className="inline-flex items-center gap-1 text-a-accent hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Liste
          </Link>
        }
        status={
          <>
            <ABadge
              tone={
                data.status === "ACTIVE"
                  ? "success"
                  : data.status === "ON_HOLD"
                    ? "warning"
                    : data.status === "BLOCKED"
                      ? "danger"
                      : "neutral"
              }
            >
              {SUPPLIER_STATUS_LABELS[data.status]}
            </ABadge>
            {data.preferred ? <ABadge tone="info">Préféré</ABadge> : null}
            {data.qualityHold ? (
              <ABadge tone="warning">Hold qualité</ABadge>
            ) : null}
          </>
        }
        primary={
          <>
            <AButton
              type="button"
              size="sm"
              onClick={() => {
                window.location.href = `/finance/banking?source=authority_x&create=1&vendorName=${encodeURIComponent(data.legalName)}`;
              }}
            >
              Payer
            </AButton>
            <AButton type="button" size="sm" onClick={() => openEdit(data)}>
              {LAYOUT_ACTIONS.edit}
            </AButton>
          </>
        }
        more={<AOverflowMenu items={overflow} />}
      />

      <APageBody>
        {actionError && (
          <p className="mb-3 text-[length:var(--a-text-sm)] text-a-danger">
            {actionError}
          </p>
        )}

        <APageSection title="Synthèse AP">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ["Factures POSTED", String(summary.counts.postedBills)],
                ["Brouillons AP", String(summary.counts.draftBills)],
                [`Ouvert (${summary.ap.currency})`, summary.ap.openTotal],
                [`Payé (${summary.ap.currency})`, summary.ap.paidTotal],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className={`${softPanel} space-y-1 p-3`}>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {label}
                </p>
                <p className="a-mono a-tabular text-[length:var(--a-text-xl)]">
                  {value}
                </p>
              </div>
            ))}
          </div>
          {summary.actionRequired.length > 0 ? (
            <ul className="mt-3 space-y-1 text-[length:var(--a-text-sm)]">
              {summary.actionRequired.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2">
                  <ABadge
                    tone={
                      a.severity === "critical"
                        ? "danger"
                        : a.severity === "high"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {a.code}
                  </ABadge>
                  {a.href ? (
                    <Link
                      href={a.href}
                      className="text-a-accent hover:underline"
                    >
                      {a.label}
                    </Link>
                  ) : (
                    <span>{a.label}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </APageSection>

        <div className="grid gap-4 lg:grid-cols-2">
          <APageSection title="Factures AP récentes">
            {summary.recent.bills.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune facture liée à ce master.
              </p>
            ) : (
              <ul className="space-y-2">
                {summary.recent.bills.map((b) => (
                  <li key={b.id} className="flex justify-between gap-2">
                    <Link
                      href={`/finance/ap-bills/${b.id}`}
                      className="a-mono text-a-accent hover:underline"
                    >
                      {b.number}
                    </Link>
                    <span className="a-mono a-tabular">{b.amountTotal}</span>
                    <ABadge tone="neutral">{b.status}</ABadge>
                  </li>
                ))}
              </ul>
            )}
            <Link
              href={`/finance/ap-bills?supplierId=${data.id}`}
              className="mt-2 inline-flex items-center gap-1 text-[length:var(--a-text-sm)] text-a-accent hover:underline"
            >
              Toutes les factures
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </APageSection>
          <APageSection title="Paiements AP récents">
            {summary.recent.payments.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucun paiement via facture liée.
              </p>
            ) : (
              <ul className="space-y-2">
                {summary.recent.payments.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span className="a-mono">{p.number}</span>
                    <span className="a-mono a-tabular">{p.amount}</span>
                    <ABadge tone="neutral">{p.status}</ABadge>
                  </li>
                ))}
              </ul>
            )}
          </APageSection>
        </div>

        <SupplierCatalogue
          key={data.id}
          supplierId={data.id}
          canEdit={data.status === "ACTIVE"}
        />

        <APageSection title="Timeline">
          {timeline.length === 0 ? (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Pas encore d’événements AP.
            </p>
          ) : (
            <ul className="space-y-2">
              {timeline.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-baseline justify-between gap-2"
                >
                  <div>
                    <Link
                      href={t.href}
                      className="text-a-accent hover:underline"
                    >
                      {t.title}
                    </Link>
                    {t.subtitle ? (
                      <span className="ml-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {t.subtitle}
                      </span>
                    ) : null}
                  </div>
                  <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                    {t.at.slice(0, 10)}
                    {t.amount ? ` · ${t.amount}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </APageSection>

        <APageSection title="Identité">
          <dl>
            <InfoRow label="Code" value={data.code} />
            <InfoRow label="Raison sociale" value={data.legalName} />
            <InfoRow label="Matricule fiscal" value={data.taxId ?? "—"} />
            <InfoRow
              label="Catégorie"
              value={SUPPLIER_CATEGORY_LABELS[data.category]}
            />
            <InfoRow
              label="Délai"
              value={data.leadTimeDays != null ? `${data.leadTimeDays} j` : "—"}
            />
            <InfoRow label="MOQ défaut" value={data.moqDefault ?? "—"} />
            <InfoRow
              label="Conditions paiement"
              value={data.paymentTerms ?? "—"}
            />
            <InfoRow label="Banque" value={data.bankName ?? "—"} />
            <InfoRow label="RIB" value={data.rib ?? "—"} />
            <InfoRow label="IBAN" value={data.iban ?? "—"} />
            <InfoRow label="Notes" value={data.notes ?? "—"} />
          </dl>
        </APageSection>

        <APageSection
          title="Contacts"
          action={
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setContactError(null);
                setContactForm({
                  name: "",
                  phone: "",
                  whatsapp: "",
                  email: "",
                  role: "",
                  isPrimary: false,
                });
                setContactOpen(true);
              }}
            >
              + Contact
            </AButton>
          }
        >
          {(data.contacts ?? []).length === 0 ? (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Aucun contact.
            </p>
          ) : (
            <ul className="space-y-2">
              {(data.contacts ?? []).map((c) => (
                <li
                  key={c.id}
                  className="a-underlay flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2"
                >
                  <span className="font-medium">{c.name}</span>
                  {c.isPrimary ? <ABadge tone="info">Principal</ABadge> : null}
                  <span className="text-a-fg-muted">{c.phone ?? "—"}</span>
                  <span className="text-a-fg-muted">{c.email ?? ""}</span>
                </li>
              ))}
            </ul>
          )}
        </APageSection>
      </APageBody>

      <ADrawer
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Éditer fournisseur"
      >
        {editForm && (
          <div className="space-y-3">
            {editError && (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {editError}
              </p>
            )}
            <Field label="Raison sociale">
              <AInput
                value={editForm.legalName}
                onChange={(e) =>
                  setEditForm({ ...editForm, legalName: e.target.value })
                }
              />
            </Field>
            <Field label="Matricule fiscal">
              <AInput
                value={editForm.taxId}
                onChange={(e) =>
                  setEditForm({ ...editForm, taxId: e.target.value })
                }
              />
            </Field>
            <Field label="Catégorie">
              <select
                className={softSelect}
                value={editForm.category}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    category: e.target.value as SupplierCategory,
                  })
                }
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {SUPPLIER_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Statut">
              <select
                className={softSelect}
                value={editForm.status}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    status: e.target.value as SupplierStatus,
                  })
                }
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {SUPPLIER_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Délai (jours)">
                <AInput
                  value={editForm.leadTimeDays}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      leadTimeDays: e.target.value,
                    })
                  }
                />
              </Field>
              <Field label="MOQ défaut">
                <AInput
                  value={editForm.moqDefault}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      moqDefault: e.target.value,
                    })
                  }
                />
              </Field>
            </div>
            <Field label="Conditions de paiement">
              <AInput
                value={editForm.paymentTerms}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    paymentTerms: e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Banque">
              <AInput
                placeholder="Nom de la banque"
                value={editForm.bankName}
                onChange={(e) =>
                  setEditForm({ ...editForm, bankName: e.target.value })
                }
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="RIB">
                <AInput
                  value={editForm.rib}
                  onChange={(e) =>
                    setEditForm({ ...editForm, rib: e.target.value })
                  }
                />
              </Field>
              <Field label="IBAN">
                <AInput
                  value={editForm.iban}
                  onChange={(e) =>
                    setEditForm({ ...editForm, iban: e.target.value })
                  }
                />
              </Field>
            </div>
            <Field label="Notes">
              <AInput
                value={editForm.notes}
                onChange={(e) =>
                  setEditForm({ ...editForm, notes: e.target.value })
                }
              />
            </Field>
            <label className="flex items-center gap-2 text-[length:var(--a-text-sm)]">
              <ASwitch
                label="Fournisseur préféré"
                checked={editForm.preferred}
                onCheckedChange={(v) =>
                  setEditForm({ ...editForm, preferred: v })
                }
              />
              Fournisseur préféré
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <AButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setEditOpen(false)}
              >
                Annuler
              </AButton>
              <AButton
                type="button"
                size="sm"
                disabled={busy || !editForm.legalName.trim()}
                onClick={() => void onSaveEdit()}
              >
                {LAYOUT_ACTIONS.save}
              </AButton>
            </div>
          </div>
        )}
      </ADrawer>

      <ADrawer
        open={contactOpen}
        onOpenChange={setContactOpen}
        title="Nouveau contact"
      >
        <div className="space-y-3">
          {contactError && (
            <p className="text-[length:var(--a-text-sm)] text-a-danger">
              {contactError}
            </p>
          )}
          <Field label="Nom">
            <AInput
              value={contactForm.name}
              onChange={(e) =>
                setContactForm({ ...contactForm, name: e.target.value })
              }
            />
          </Field>
          <Field label="Téléphone">
            <AInput
              value={contactForm.phone}
              onChange={(e) =>
                setContactForm({ ...contactForm, phone: e.target.value })
              }
            />
          </Field>
          <Field label="WhatsApp">
            <AInput
              value={contactForm.whatsapp}
              onChange={(e) =>
                setContactForm({
                  ...contactForm,
                  whatsapp: e.target.value,
                })
              }
            />
          </Field>
          <Field label="E-mail">
            <AInput
              value={contactForm.email}
              onChange={(e) =>
                setContactForm({ ...contactForm, email: e.target.value })
              }
            />
          </Field>
          <Field label="Rôle">
            <AInput
              value={contactForm.role}
              onChange={(e) =>
                setContactForm({ ...contactForm, role: e.target.value })
              }
            />
          </Field>
          <label className="flex items-center gap-2 text-[length:var(--a-text-sm)]">
            <ASwitch
              label="Contact principal"
              checked={contactForm.isPrimary}
              onCheckedChange={(v) =>
                setContactForm({ ...contactForm, isPrimary: v })
              }
            />
            Contact principal
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <AButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setContactOpen(false)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy || !contactForm.name.trim()}
              onClick={() => void onAddContact()}
            >
              Ajouter
            </AButton>
          </div>
        </div>
      </ADrawer>
    </div>
  );
}

type CatalogueDraft = {
  entry: SupplierProduct | null;
  productId: string;
  preferred: boolean;
  price: SupplierPriceInput;
};

function catalogueToday() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Tunis",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function SupplierCatalogue({
  supplierId,
  canEdit,
}: {
  supplierId: string;
  canEdit: boolean;
}) {
  const [at, setAt] = useState(catalogueToday);
  const [items, setItems] = useState<SupplierProduct[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState<CatalogueDraft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [taxes, setTaxes] = useState<TaxCode[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupReload, setLookupReload] = useState(0);
  const mutation = useRef(false);
  const epoch = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const version = ++epoch.current;
    setLoading(true);
    setError(null);
    setItems([]);
    setCursor(null);
    void fetchSupplierProducts(supplierId, at).then((res) => {
      if (cancelled || version !== epoch.current) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setItems(res.data.items);
      setCursor(res.data.nextCursor);
    });
    return () => {
      cancelled = true;
    };
  }, [supplierId, at, reload]);

  const formOpen = draft !== null;
  const editingId = draft?.entry?.id;
  useEffect(() => {
    if (!formOpen) return;
    let cancelled = false;
    setLookupBusy(true);
    setLookupError(null);
    setProducts([]);
    const timer = setTimeout(() => {
      void Promise.all([fetchProducts(search), fetchTaxCodes()]).then(
        ([p, t]) => {
          if (cancelled) return;
          setLookupBusy(false);
          if (!p.ok || !t.ok) {
            setLookupError(
              !p.ok ? p.message : !t.ok ? t.message : "Données indisponibles",
            );
            return;
          }
          setProducts(p.data.items.filter((v) => v.status === "ACTIVE"));
          setTaxes(
            t.data.items.filter(
              (v) => v.active && v.kind === "VAT" && v.status === "ACTIVE",
            ),
          );
        },
      );
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formOpen, editingId, search, lookupReload]);

  function openPrice(entry: SupplierProduct | null) {
    const price = entry?.currentPrice ?? entry?.prices[0];
    setFormError(null);
    setConflict(false);
    setSaved(false);
    setSearch("");
    setDraft({
      entry,
      productId: entry?.productId ?? "",
      preferred: entry?.preferred ?? false,
      price: {
        unitPrice: price?.unitPrice ?? "",
        priceBasis: price?.priceBasis ?? "HT",
        uom: entry?.uom ?? "",
        validFrom: catalogueToday(),
        taxCodeId: price?.taxCodeId ?? "",
      },
    });
  }

  async function moreProducts() {
    if (!cursor || mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setError(null);
    const version = epoch.current;
    try {
      const res = await fetchSupplierProducts(supplierId, at, cursor);
      if (version !== epoch.current) return;
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setItems((prev) => [
        ...prev,
        ...res.data.items.filter((item) => !prev.some((p) => p.id === item.id)),
      ]);
      setCursor(res.data.nextCursor);
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  async function changeProduct(
    entry: SupplierProduct,
    fields: { active?: boolean; preferred?: boolean },
  ) {
    if (!canEdit || mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await updateSupplierProduct(supplierId, entry.id, {
        version: entry.version,
        ...fields,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setSaved(true);
      setReload((n) => n + 1);
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  async function savePrice() {
    if (!draft || !canEdit || conflict || mutation.current) return;
    const unitPrice = draft.price.unitPrice.trim().replace(",", ".");
    if (
      !/^\d{1,15}(?:\.\d{1,3})?$/.test(unitPrice) ||
      !/[1-9]/.test(unitPrice)
    ) {
      setFormError("Prix positif requis, avec au maximum trois décimales.");
      return;
    }
    mutation.current = true;
    setBusy(true);
    setFormError(null);
    try {
      const body = { ...draft.price, unitPrice };
      const res = draft.entry
        ? await addSupplierPrice(supplierId, draft.entry.id, {
            ...body,
            version: draft.entry.version,
          })
        : await addSupplierProduct(supplierId, {
            ...body,
            productId: draft.productId,
            preferred: draft.preferred,
          });
      if (!res.ok) {
        setFormError(res.message);
        setConflict(res.status === 409 || res.status === 0);
        return;
      }
      setDraft(null);
      setSaved(true);
      setReload((n) => n + 1);
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  async function refreshPriceVersion() {
    if (!draft || mutation.current) return;
    mutation.current = true;
    setBusy(true);
    try {
      let next: string | undefined;
      do {
        const res = await fetchSupplierProducts(supplierId, at, next);
        if (!res.ok) {
          setFormError(res.message);
          return;
        }
        const found = res.data.items.find(
          (p) => p.productId === draft.productId,
        );
        if (found) {
          setDraft({
            ...draft,
            entry: found,
            price: { ...draft.price, uom: found.uom },
          });
          setConflict(false);
          setFormError(
            `Saisie conservée. Dernier tarif : ${found.prices[0]?.unitPrice ?? "—"} ${found.prices[0]?.priceBasis ?? ""}, effet ${found.prices[0]?.validFrom ?? "—"}. Vérifiez avant d’ajouter une révision.`,
          );
          return;
        }
        next = res.data.nextCursor ?? undefined;
      } while (next);
      if (!draft.entry) {
        setConflict(false);
        setFormError("Aucun tarif enregistré. Vous pouvez réessayer.");
      } else
        setFormError("Produit introuvable. Fermez la fenêtre et actualisez.");
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  return (
    <APageSection title="Produits et tarifs fournisseur">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label>
          Tarif applicable au
          <AInput
            type="date"
            required
            value={at}
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) setAt(e.target.value);
            }}
          />
        </label>
        <AButton
          type="button"
          variant="secondary"
          disabled={busy || loading}
          onClick={() => setReload((n) => n + 1)}
        >
          Actualiser les tarifs
        </AButton>
        {canEdit ? (
          <AButton
            type="button"
            disabled={busy || loading}
            onClick={() => openPrice(null)}
          >
            Ajouter un produit
          </AButton>
        ) : null}
      </div>
      <p className="mb-3 text-a-fg-muted">
        Tarifs datés en TND, base HT ou TTC explicite. Aucun ancien document
        n’est recalculé.
      </p>
      {saved ? (
        <p role="status" className="mb-3 text-a-success">
          Catalogue enregistré ; historique conservé.
        </p>
      ) : null}
      {loading ? <ASkeleton className="h-28 w-full" /> : null}
      {error ? (
        <AErrorState
          message={error}
          retryable
          onRetry={() => setReload((n) => n + 1)}
        />
      ) : null}
      {!loading && !error && items.length === 0 ? (
        <p>Aucun produit tarifé pour ce fournisseur.</p>
      ) : null}
      <div className="space-y-3">
        {items.map((item) => (
          <article key={item.id} className={`${softPanel} p-3`}>
            <h3 className="font-medium">
              {item.sku} — {item.name}
            </h3>
            <p className="text-a-fg-muted">
              Unité : {item.uom} · {item.active ? "Actif" : "Désactivé"}
              {item.preferred ? " · Fournisseur préféré pour cet article" : ""}
            </p>
            <p className="my-2 a-tabular">
              {item.currentPrice
                ? `${item.currentPrice.unitPrice} TND ${item.currentPrice.priceBasis} / ${item.currentPrice.uom} — ${item.currentPrice.taxCode} — depuis le ${item.currentPrice.validFrom}`
                : "Aucun tarif applicable à cette date"}
            </p>
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <AButton
                  type="button"
                  size="sm"
                  disabled={busy || !item.active}
                  onClick={() => openPrice(item)}
                >
                  Nouveau tarif
                </AButton>
                <AButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy || !item.active}
                  onClick={() =>
                    void changeProduct(item, { preferred: !item.preferred })
                  }
                >
                  {item.preferred ? "Retirer préféré" : "Définir préféré"}
                </AButton>
                <AButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void changeProduct(item, { active: !item.active })
                  }
                >
                  {item.active ? "Désactiver" : "Réactiver"}
                </AButton>
              </div>
            ) : null}
            <details className="mt-3">
              <summary className="cursor-pointer text-a-accent">
                Historique des tarifs ({item.prices.length})
              </summary>
              <ul className="mt-2 space-y-1 text-[length:var(--a-text-sm)]">
                {item.prices.map((p) => (
                  <li key={p.id}>
                    {p.validFrom} · {p.unitPrice} TND {p.priceBasis} / {p.uom} ·{" "}
                    {p.taxCode} — {p.taxLabel} · révision {p.revision}
                    {p.id === item.currentPrice?.id ? " · applicable" : ""}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-a-fg-muted">
                À date d’effet identique, la dernière révision s’applique ; les
                précédentes restent consultables.
              </p>
            </details>
          </article>
        ))}
      </div>
      {cursor ? (
        <AButton
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => void moreProducts()}
        >
          Charger la suite des produits
        </AButton>
      ) : null}
      <ADrawer
        open={formOpen}
        onOpenChange={(open) => {
          if (!open && !busy) setDraft(null);
        }}
        title={
          draft?.entry
            ? "Nouveau tarif fournisseur"
            : "Ajouter un produit fournisseur"
        }
      >
        {draft ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void savePrice();
            }}
          >
            {formError ? (
              <p role="alert" className="text-a-danger">
                {formError}
              </p>
            ) : null}
            {conflict ? (
              <AButton
                type="button"
                disabled={busy}
                onClick={() => void refreshPriceVersion()}
              >
                Recharger la version sans perdre la saisie
              </AButton>
            ) : null}
            {draft.entry ? (
              <p>
                {draft.entry.sku} — {draft.entry.name}
              </p>
            ) : (
              <>
                <label className="block">
                  Rechercher un produit actif
                  <AInput
                    value={search}
                    disabled={busy}
                    placeholder="Nom ou code produit"
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setProducts([]);
                      setDraft({
                        ...draft,
                        productId: "",
                        price: { ...draft.price, uom: "" },
                      });
                    }}
                  />
                </label>
                <label className="block">
                  Produit
                  <select
                    className={softSelect}
                    required
                    value={draft.productId}
                    disabled={busy || lookupBusy}
                    onChange={(e) => {
                      const product = products.find(
                        (p) => p.id === e.target.value,
                      );
                      setDraft({
                        ...draft,
                        productId: product?.id ?? "",
                        price: { ...draft.price, uom: product?.uom ?? "" },
                      });
                    }}
                  >
                    <option value="">
                      {lookupBusy ? "Recherche…" : "Choisir un produit actif"}
                    </option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} ({p.uom})
                      </option>
                    ))}
                  </select>
                </label>
                {!lookupBusy && !lookupError && products.length === 0 ? (
                  <p className="text-a-fg-muted">
                    Aucun produit actif trouvé. Créez ou activez l’article dans
                    Produits.
                  </p>
                ) : null}
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.preferred}
                    disabled={busy}
                    onChange={(e) =>
                      setDraft({ ...draft, preferred: e.target.checked })
                    }
                  />
                  Fournisseur préféré pour cet article
                </label>
                {draft.preferred ? (
                  <p className="text-a-fg-muted">
                    Remplace le fournisseur préféré précédemment défini pour cet
                    article.
                  </p>
                ) : null}
              </>
            )}
            {lookupError ? (
              <AErrorState
                message={lookupError}
                retryable
                onRetry={() => setLookupReload((n) => n + 1)}
              />
            ) : null}
            {!lookupBusy && !lookupError && taxes.length === 0 ? (
              <p className="text-a-warning">
                Aucun code TVA actif accessible. Vérifiez la configuration
                fiscale et vos droits.
              </p>
            ) : null}
            <SupplierPriceFields
              value={draft.price}
              onChange={(price) => setDraft({ ...draft, price })}
              disabled={busy || lookupBusy}
              taxes={taxes}
            />
            <p className="text-a-fg-muted">
              L’unité est celle du produit, sans conversion implicite. Le taux
              fiscal sera vérifié à la date de l’achat.
            </p>
            <div className="flex justify-end gap-2">
              <AButton
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => setDraft(null)}
              >
                Annuler
              </AButton>
              <AButton
                type="submit"
                disabled={
                  !canEdit ||
                  busy ||
                  conflict ||
                  lookupBusy ||
                  !!lookupError ||
                  !draft.productId ||
                  !taxes.some((t) => t.id === draft.price.taxCodeId)
                }
              >
                {busy ? "Enregistrement…" : "Enregistrer le tarif"}
              </AButton>
            </div>
          </form>
        ) : null}
      </ADrawer>
    </APageSection>
  );
}
