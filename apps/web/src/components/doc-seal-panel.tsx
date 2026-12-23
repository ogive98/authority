"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ABadge,
  AButton,
  AField,
  AFormSection,
  AInput,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { softSelect } from "@/lib/d294-ui";
import { DocSealModeSelect } from "@/components/doc-seal-mode-select";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";

type SealRow = {
  docNumber: string;
  docType: string;
  status: string;
  visibility: string;
  issuedAt: string;
};

type SealPreferences = {
  defaultVisibility: string;
  verifyBaseUrl: string;
};

const DOC_TYPE_LABELS_FR: Record<string, string> = {
  INVOICE: "Facture",
  CREDIT_NOTE: "Avoir",
  STATEMENT: "Relevé de compte",
  QUOTE: "Devis",
  PREPARATION_SHEET: "Fiche de préparation",
  TRANSFER_ORDER: "Ordre de virement",
  BULLETIN: "Bulletin de paie",
  CONTRACT: "Contrat",
  ATTESTATION: "Attestation",
  PPE_DISCHARGE: "Décharge EPI",
  CASH_RECEIPT: "Reçu de caisse",
  CASH_DISBURSEMENT: "Décaissement",
  DELIVERY_NOTE: "Bon de livraison",
  SALUBRITY_CERT: "Certificat de salubrité",
  DOCUMENT: "Document",
};

function statusTone(status: string) {
  return status === "VALID"
    ? "success"
    : status === "VOIDED"
      ? "warning"
      : "neutral";
}

export function DocSealPanel() {
  const locale = useIntlLocale();
  const [prefs, setPrefs] = useState<SealPreferences | null>(null);
  const [visibility, setVisibility] = useState("PUBLIC");
  const [baseUrl, setBaseUrl] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [prefErr, setPrefErr] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [rows, setRows] = useState<SealRow[] | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/v1/doc-seal/preferences", {
          credentials: "include",
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (cancelled) return;
        if (!res.ok) {
          setPrefErr(
            res.status === 403
              ? "Permission documents.read requise."
              : `Préférences indisponibles (HTTP ${res.status}).`,
          );
          return;
        }
        const body = (await res.json()) as SealPreferences;
        setPrefs(body);
        setVisibility(body.defaultVisibility);
        setBaseUrl(body.verifyBaseUrl);
      } catch {
        if (!cancelled) setPrefErr("Réseau indisponible.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const search = useCallback(async () => {
    const query = q.trim();
    if (!query) {
      setRows([]);
      return;
    }
    setSearchBusy(true);
    setSearchErr(null);
    try {
      const res = await fetch(
        `/api/v1/doc-seal/search?q=${encodeURIComponent(query)}`,
        {
          credentials: "include",
          headers: { Accept: "application/json" },
          cache: "no-store",
        },
      );
      if (!res.ok) {
        setSearchErr(
          res.status === 403
            ? "Permission documents.read requise."
            : `HTTP ${res.status}`,
        );
        setRows(null);
        return;
      }
      const body = (await res.json()) as { items: SealRow[] };
      setRows(body.items);
    } catch {
      setSearchErr("Réseau indisponible.");
      setRows(null);
    } finally {
      setSearchBusy(false);
    }
  }, [q]);

  async function save() {
    setSaveBusy(true);
    setSaveMsg(null);
    setSaveErr(null);
    const res = await fetch("/api/v1/doc-seal/preferences", {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        defaultVisibility: visibility,
        verifyBaseUrl: baseUrl.trim(),
      }),
    });
    setSaveBusy(false);
    const body = (await res.json().catch(() => ({}))) as {
      defaultVisibility?: string;
      verifyBaseUrl?: string;
      message?: string;
    };
    if (!res.ok) {
      setSaveErr(body.message ?? `HTTP ${res.status}`);
      return;
    }
    const next: SealPreferences = {
      defaultVisibility: body.defaultVisibility ?? visibility,
      verifyBaseUrl: body.verifyBaseUrl ?? baseUrl.trim(),
    };
    setPrefs(next);
    setVisibility(next.defaultVisibility);
    setBaseUrl(next.verifyBaseUrl);
    setSaveMsg("Préférences enregistrées.");
  }

  return (
    <AFormSection
      title="Sceaux documentaires"
      description="QR + numéro vérifiables sur /verify · réimpressions filigranées COPIE."
      className="mb-4"
    >
      {prefErr ? (
        <p className="text-[length:var(--a-text-xs)] text-a-warning-fg">
          {prefErr}
        </p>
      ) : null}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <AField
            label="Visibilité par défaut"
            htmlFor="seal-visibility"
            hint="PUBLIC : /verify sans connexion · AUTHENTICATED : vérification après connexion."
          >
            <select
              id="seal-visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              className={softSelect}
              disabled={!prefs}
            >
              <option value="PUBLIC">PUBLIC</option>
              <option value="AUTHENTICATED">AUTHENTICATED</option>
            </select>
          </AField>
          <AField
            label="URL publique de vérification"
            htmlFor="seal-base-url"
            hint="Ex. https://erp.example.tn — vide : le QR contient le payload brut."
          >
            <AInput
              id="seal-base-url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://…"
              disabled={!prefs}
            />
          </AField>
          <div className="flex items-center gap-3">
            <AButton
              type="button"
              size="sm"
              onClick={() => void save()}
              disabled={saveBusy || !prefs}
            >
              {saveBusy ? "Enregistrement…" : "Enregistrer"}
            </AButton>
            {saveMsg ? (
              <span className="text-[length:var(--a-text-xs)] text-a-success-fg">
                {saveMsg}
              </span>
            ) : null}
            {saveErr ? (
              <span className="text-[length:var(--a-text-xs)] text-a-danger-fg">
                {saveErr}
              </span>
            ) : null}
          </div>
          <DocSealModeSelect />
        </div>

        <div className="space-y-3">
          <AField
            label="Rechercher un sceau"
            htmlFor="seal-search"
            hint="Numéro métier ou préfixe (ex. INV-2026)."
          >
            <div className="flex items-end gap-2">
              <AInput
                id="seal-search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="FA-2026…"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void search();
                  }
                }}
              />
              <AButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void search()}
                disabled={searchBusy}
              >
                {searchBusy ? "Recherche…" : "Chercher"}
              </AButton>
            </div>
          </AField>
          {searchErr ? (
            <p className="text-[length:var(--a-text-xs)] text-a-danger-fg">
              {searchErr}
            </p>
          ) : null}
          {rows && rows.length === 0 ? (
            <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Aucun sceau pour cette recherche.
            </p>
          ) : null}
          {rows && rows.length > 0 ? (
            <ASoftTable>
              <ASoftThead>
                <ASoftTr>
                  <ASoftTh>N°</ASoftTh>
                  <ASoftTh>Type</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                  <ASoftTh>Visibilité</ASoftTh>
                  <ASoftTh>Émis le</ASoftTh>
                </ASoftTr>
              </ASoftThead>
              <tbody>
                {rows.map((row) => (
                  <ASoftTr key={row.docNumber}>
                    <ASoftTd className="a-mono">{row.docNumber}</ASoftTd>
                    <ASoftTd>
                      {DOC_TYPE_LABELS_FR[row.docType] ?? row.docType}
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge tone={statusTone(row.status)}>
                        {row.status}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd>{row.visibility}</ASoftTd>
                    <ASoftTd>
                      {formatIntlDateTime(row.issuedAt, locale, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          ) : null}
        </div>
      </div>
    </AFormSection>
  );
}
