"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AButton, AErrorState, AInput } from "@/components/a";
import { softPanel } from "@/lib/d294-ui";
import {
  fetchBusinessContext,
  fetchCompany,
  updateCompany,
  type BusinessCompanyDetail,
} from "@/lib/business-auth";

type Props = {
  canWrite: boolean;
};

type Draft = {
  legalName: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  fiscalMatricule: string;
  factorySite: string;
  logoDocumentId: string;
  country: string;
  currency: string;
  timezone: string;
  vatNumber: string;
};

function toDraft(c: BusinessCompanyDetail): Draft {
  return {
    legalName: c.legalName,
    addressLine1: c.addressLine1 ?? "",
    addressLine2: c.addressLine2 ?? "",
    city: c.city ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    website: c.website ?? "",
    fiscalMatricule: c.fiscalMatricule ?? "",
    factorySite: c.factorySite ?? "",
    logoDocumentId: c.logoDocumentId ?? "",
    country: c.country ?? "TN",
    currency: c.currency ?? "TND",
    timezone: c.timezone ?? "Africa/Tunis",
    vatNumber: c.vatNumber ?? "",
  };
}

/** D338 — fiche émetteur société (en-tête facture FATTURA). */
export function PrefsSocieteEmitterPanel({ canWrite }: Props) {
  const [company, setCompany] = useState<BusinessCompanyDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    setCompany(null);
    setDraft(null);
    const context = await fetchBusinessContext();
    if (!context.ok) {
      setLoadError(context.message);
      return;
    }
    const id = context.data.companyId;
    if (!id) {
      setLoadError("Aucune société active. Sélectionnez une société.");
      return;
    }
    const detail = await fetchCompany(id);
    if (!detail.ok) {
      setLoadError(detail.message);
      return;
    }
    setCompany(detail.data);
    setDraft(toDraft(detail.data));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSave() {
    if (!company || !draft || !canWrite || busy || logoBusy) return;
    setSaveError(null);
    setSaveMsg(null);
    const legalName = draft.legalName.trim();
    if (!legalName) {
      setSaveError("La raison sociale est obligatoire.");
      return;
    }
    const country = draft.country.trim().toUpperCase();
    const currency = draft.currency.trim().toUpperCase();
    const timezone = draft.timezone.trim();
    if (!/^[A-Z]{2}$/.test(country)) {
      setSaveError("Pays : code ISO à 2 lettres (ex. TN).");
      return;
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      setSaveError("Devise : code ISO à 3 lettres (ex. TND).");
      return;
    }
    if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(timezone)) {
      setSaveError("Fuseau horaire invalide (ex. Africa/Tunis).");
      return;
    }
    setBusy(true);
    const trim = (v: string) => v.trim();
    const res = await updateCompany(company.id, {
      legalName,
      addressLine1: trim(draft.addressLine1) || null,
      addressLine2: trim(draft.addressLine2) || null,
      city: trim(draft.city) || null,
      phone: trim(draft.phone) || null,
      email: trim(draft.email) || null,
      website: trim(draft.website) || null,
      fiscalMatricule: trim(draft.fiscalMatricule) || null,
      factorySite: trim(draft.factorySite) || null,
      logoDocumentId: trim(draft.logoDocumentId) || null,
      country,
      currency,
      timezone,
      vatNumber: trim(draft.vatNumber) || null,
    });
    setBusy(false);
    if (!res.ok) {
      setSaveError(res.message);
      return;
    }
    setCompany(res.data);
    setDraft(toDraft(res.data));
    setSaveMsg("Fiche société enregistrée.");
  }

  async function onLogoFile(file: File) {
    if (!company || !draft || !canWrite || busy || logoBusy) return;
    setLogoBusy(true);
    setSaveError(null);
    setSaveMsg(null);
    const form = new FormData();
    form.set("title", "Logo société");
    form.set("visibility", "INTERNAL");
    form.set("linkType", "NONE");
    form.set("file", file);
    try {
      const res = await fetch("/api/v1/documents", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const body = (await res.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        code?: string;
      };
      if (!res.ok || !body.id) {
        setSaveError(body.message ?? body.code ?? `HTTP ${res.status}`);
        return;
      }
      setDraft((d) => (d ? { ...d, logoDocumentId: body.id! } : d));
      setSaveMsg("Logo déposé — enregistrez la fiche pour le lier.");
    } catch {
      setSaveError("Réseau indisponible.");
    } finally {
      setLogoBusy(false);
    }
  }

  const fields: Array<{
    key: keyof Draft;
    label: string;
    maxLength: number;
    required?: boolean;
    mono?: boolean;
  }> = [
    { key: "legalName", label: "Raison sociale", maxLength: 200, required: true },
    { key: "addressLine1", label: "Adresse (ligne 1)", maxLength: 160 },
    { key: "addressLine2", label: "Adresse (ligne 2)", maxLength: 160 },
    { key: "city", label: "Ville", maxLength: 80 },
    { key: "phone", label: "Téléphone / Fax / GSM", maxLength: 40 },
    { key: "email", label: "Email", maxLength: 120 },
    { key: "website", label: "Site web", maxLength: 160 },
    { key: "fiscalMatricule", label: "Matricule fiscal", maxLength: 40, mono: true },
    { key: "vatNumber", label: "N° TVA", maxLength: 40, mono: true },
    { key: "country", label: "Pays (ISO 2 lettres)", maxLength: 2, mono: true },
    { key: "currency", label: "Devise (ISO 3 lettres)", maxLength: 3, mono: true },
    { key: "timezone", label: "Fuseau horaire (IANA)", maxLength: 64 },
    { key: "factorySite", label: "Site de l'usine", maxLength: 160 },
  ];

  return (
    <section className={`${softPanel} max-w-xl space-y-4`}>
      <div>
        <h2 className="text-[length:var(--a-text-md)] font-medium text-a-accent">
          Fiche émetteur (en-tête facture)
        </h2>
        <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
          Informations imprimées sur le modèle FATTURA : bloc société,
          matricule fiscal, site de l&apos;usine et logo.
        </p>
      </div>

      {loadError ? (
        <AErrorState message={loadError} retryable onRetry={() => void load()} />
      ) : draft === null ? (
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Chargement…
        </p>
      ) : (
        <>
          {company ? (
            <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
              Société active : <span className="a-mono">{company.code}</span>
              {" — "}{company.legalName}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <label key={f.key} className="block space-y-1">
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {f.label}{f.required ? " *" : ""}
                </span>
                <AInput
                  value={draft[f.key]}
                  disabled={!canWrite || busy || logoBusy}
                  required={f.required}
                  maxLength={f.maxLength}
                  className={f.mono ? "a-mono" : undefined}
                  onChange={(e) => {
                    const upper =
                      f.key === "country" || f.key === "currency"
                        ? e.target.value.toUpperCase()
                        : e.target.value;
                    setDraft((d) => (d ? { ...d, [f.key]: upper } : d));
                  }}
                />
              </label>
            ))}
          </div>

          <div className="space-y-1">
            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
              Logo (document GED)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <AInput
                value={draft.logoDocumentId}
                disabled={!canWrite || busy || logoBusy}
                className="a-mono flex-1"
                placeholder="UUID du document"
                onChange={(e) =>
                  setDraft((d) =>
                    d ? { ...d, logoDocumentId: e.target.value } : d,
                  )
                }
              />
              {canWrite ? (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    disabled={!canWrite || busy || logoBusy}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void onLogoFile(f);
                      e.target.value = "";
                    }}
                  />
                  <AButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy || logoBusy}
                    onClick={() => fileRef.current?.click()}
                  >
                    {logoBusy ? "…" : "Déposer le logo"}
                  </AButton>
                </>
              ) : null}
            </div>
          </div>

          {saveError ? (
            <p className="text-[length:var(--a-text-xs)] text-a-danger">
              {saveError}
            </p>
          ) : null}
          {saveMsg ? (
            <p className="text-[length:var(--a-text-xs)] text-a-success">
              {saveMsg}
            </p>
          ) : null}

          {canWrite ? (
            <div className="flex justify-end">
              <AButton
                type="button"
                size="sm"
                disabled={busy || logoBusy || !draft.legalName.trim()}
                onClick={() => void onSave()}
              >
                {busy ? "…" : "Enregistrer la fiche"}
              </AButton>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
