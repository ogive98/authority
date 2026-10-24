"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AButton, AErrorState, AInput } from "@/components/a";
import { softPanel } from "@/lib/d294-ui";
import {
  fetchCompany,
  listAssignedCompanies,
  updateCompany,
  type BusinessCompanyDetail,
} from "@/lib/business-auth";

type Props = {
  canWrite: boolean;
};

type Draft = {
  addressLine1: string;
  addressLine2: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  fiscalMatricule: string;
  factorySite: string;
  logoDocumentId: string;
};

function toDraft(c: BusinessCompanyDetail): Draft {
  return {
    addressLine1: c.addressLine1 ?? "",
    addressLine2: c.addressLine2 ?? "",
    city: c.city ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    website: c.website ?? "",
    fiscalMatricule: c.fiscalMatricule ?? "",
    factorySite: c.factorySite ?? "",
    logoDocumentId: c.logoDocumentId ?? "",
  };
}

/** D338 — fiche émetteur société (en-tête facture FATTURA). */
export function PrefsSocieteEmitterPanel({ canWrite }: Props) {
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    const list = await listAssignedCompanies();
    if (!list.ok) {
      setLoadError(list.message);
      return;
    }
    const id = list.data[0]?.id;
    if (!id) {
      setLoadError("Aucune société assignée.");
      return;
    }
    const detail = await fetchCompany(id);
    if (!detail.ok) {
      setLoadError(detail.message);
      return;
    }
    setCompanyId(id);
    setDraft(toDraft(detail.data));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSave() {
    if (!companyId || !draft) return;
    setBusy(true);
    setSaveError(null);
    setSaveMsg(null);
    const trim = (v: string) => v.trim();
    const res = await updateCompany(companyId, {
      addressLine1: trim(draft.addressLine1) || null,
      addressLine2: trim(draft.addressLine2) || null,
      city: trim(draft.city) || null,
      phone: trim(draft.phone) || null,
      email: trim(draft.email) || null,
      website: trim(draft.website) || null,
      fiscalMatricule: trim(draft.fiscalMatricule) || null,
      factorySite: trim(draft.factorySite) || null,
      logoDocumentId: trim(draft.logoDocumentId) || null,
    });
    setBusy(false);
    if (!res.ok) {
      setSaveError(res.message);
      return;
    }
    setDraft(toDraft(res.data));
    setSaveMsg("Fiche société enregistrée.");
  }

  async function onLogoFile(file: File) {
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
    mono?: boolean;
  }> = [
    { key: "addressLine1", label: "Adresse (ligne 1)" },
    { key: "addressLine2", label: "Adresse (ligne 2)" },
    { key: "city", label: "Ville" },
    { key: "phone", label: "Téléphone" },
    { key: "email", label: "Email" },
    { key: "website", label: "Site web" },
    { key: "fiscalMatricule", label: "Matricule fiscal", mono: true },
    { key: "factorySite", label: "Site de l'usine" },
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
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <label key={f.key} className="block space-y-1">
                <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {f.label}
                </span>
                <AInput
                  value={draft[f.key]}
                  disabled={!canWrite}
                  className={f.mono ? "a-mono" : undefined}
                  onChange={(e) =>
                    setDraft((d) => (d ? { ...d, [f.key]: e.target.value } : d))
                  }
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
                disabled={!canWrite}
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
                    disabled={logoBusy}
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
                disabled={busy}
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
