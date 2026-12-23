"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { BadgeCheck, Ban, FileQuestion, Lock, ShieldAlert } from "lucide-react";
import { AButton } from "@/components/a/a-button";
import { AInput } from "@/components/a/a-input";
import { BrandLoginFrame } from "@/components/brand/brand-login-frame";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";

const VERIFY_PAYLOAD_API = "/api/v1/doc-seal/verify";
const VERIFY_UID_API = "/api/v1/doc-seal/verify-uid";
const VERIFY_FILE_API = "/api/v1/doc-seal/verify-file";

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

type VerifyStatus =
  | "VALID"
  | "VOIDED"
  | "UNKNOWN"
  | "UNVERIFIABLE"
  | "SIGNATURE_INVALID"
  | "AUTH_REQUIRED";

type VerifyReport = {
  found?: boolean;
  status?: VerifyStatus;
  signatureValid?: boolean;
  requiresAuth?: boolean;
  docType?: string | null;
  docNumber?: string | null;
  issuedAt?: string | null;
  company?: { code: string; legalName: string } | null;
  fileMatch?: boolean | null;
  fileSha256?: string;
  message?: string | string[];
};

type Phase = "checking" | "result" | "form" | "error";
type VerificationKind = "payload" | "uid" | "file";

async function fetchVerification(
  url: string,
  authenticatedUrl: string,
  init: RequestInit,
) {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as VerifyReport;
  if (res.ok && body.status === "AUTH_REQUIRED") {
    const authenticated = await fetch(authenticatedUrl, init);
    if (authenticated.status !== 401 && authenticated.status !== 403) {
      return {
        res: authenticated,
        body: (await authenticated.json().catch(() => ({}))) as VerifyReport,
      };
    }
  }
  return { res, body };
}

function readVerificationCode(input: string): string {
  const value = input.trim();
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.searchParams.get("d")?.trim() || value;
    }
  } catch {}
  return value;
}

function formatDate(iso: string | null, tag: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return formatIntlDateTime(d, tag, {
    dateStyle: "long",
    timeStyle: "short",
  });
}

function docTypeLabel(docType: string | null): string {
  if (!docType) return "—";
  return DOC_TYPE_LABELS_FR[docType] ?? docType;
}

export default function VerifyClient({
  payload,
  uid,
}: {
  payload: string | null;
  uid: string | null;
}) {
  const intlTag = useIntlLocale();
  const [phase, setPhase] = useState<Phase>(payload || uid ? "checking" : "form");
  const [report, setReport] = useState<VerifyReport | null>(null);
  const [input, setInput] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [verificationKind, setVerificationKind] = useState<VerificationKind>(
    payload ? "payload" : "uid",
  );

  const applyError = useCallback((message: string) => {
    setApiError(message);
    setReport(null);
    setPhase("error");
  }, []);

  const runVerify = useCallback(
    async (code: string, mode: "payload" | "uid") => {
      setPhase("checking");
      setApiError(null);
      setVerificationKind(mode);
      try {
        const endpoint = mode === "payload" ? VERIFY_PAYLOAD_API : VERIFY_UID_API;
        const query = `${mode === "payload" ? "d" : "uid"}=${encodeURIComponent(code)}`;
        const { res, body } = await fetchVerification(
          `${endpoint}?${query}`,
          `${endpoint}-auth?${query}`,
          {
            cache: "no-store",
            credentials: "include",
            headers: { Accept: "application/json" },
          },
        );
        if (!res.ok) {
          if (res.status >= 500) {
            setApiError("Service de vérification indisponible. Réessayez plus tard.");
          } else if (Array.isArray(body.message)) {
            setApiError(body.message.join(" "));
          } else if (typeof body.message === "string" && body.message) {
            setApiError(body.message);
          } else {
            setApiError("Code non reconnu.");
          }
          setReport(null);
          setPhase("error");
          return;
        }
        setReport(body);
        setPhase("result");
      } catch {
        setReport(null);
        setApiError(
          "Service de vérification indisponible. Vérifiez que l'API AUTHORITY tourne.",
        );
        setPhase("error");
      }
    },
    [],
  );

  useEffect(() => {
    if (payload) {
      void runVerify(payload, "payload");
    } else if (uid) {
      void runVerify(uid, "uid");
    }
  }, [payload, uid, runVerify]);

  const runVerifyFile = useCallback(
    async (pdf: File, code: string | null) => {
      setPhase("checking");
      setApiError(null);
      setVerificationKind("file");
      try {
        const form = new FormData();
        form.set("file", pdf);
        if (code) form.set(/^AUTH[12]~/i.test(code) ? "d" : "uid", code);
        const { res, body } = await fetchVerification(
          VERIFY_FILE_API,
          `${VERIFY_FILE_API}-auth`,
          {
            method: "POST",
            body: form,
            cache: "no-store",
            credentials: "include",
          },
        );
        if (!res.ok) {
          const message = res.status >= 500
            ? "Service de vérification indisponible. Réessayez plus tard."
            : Array.isArray(body.message)
              ? body.message.join(" ")
              : typeof body.message === "string" && body.message
                ? body.message
                : "Vérification du fichier impossible.";
          applyError(message);
          return;
        }
        setReport(body);
        setPhase("result");
      } catch {
        applyError(
          "Service de vérification indisponible. Vérifiez que l'API AUTHORITY tourne.",
        );
      }
    },
    [applyError],
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    const code = readVerificationCode(input);
    if (!code && !file) return;
    setBusy(true);
    if (file) {
      await runVerifyFile(file, code || null);
    } else {
      const isUid = !/^AUTH[12]~/i.test(code);
      await runVerify(code, isUid ? "uid" : "payload");
    }
    setBusy(false);
  }

  const status = report?.status;

  return (
    <BrandLoginFrame
      kicker="Vérification documentaire"
      subtitle="Authenticité d'un document émis par AUTHORITY"
      footer={
        <p className="text-center text-[10px] leading-relaxed text-a-fg-subtle">
          Scannez le QR code imprimé, saisissez son numéro ou déposez le PDF
          émis.{" "}
          <Link href="/login" className="text-a-accent hover:underline">
            Accès ERP
          </Link>
        </p>
      }
    >
      {phase === "form" || phase === "error" ? (
        <form onSubmit={submit} className="a-login-form space-y-3">
          <div className="a-login-card">
            <div className="a-login-field">
              <label
                htmlFor="verify-code"
                className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
              >
                Code du QR ou n° du document
              </label>
              <div className="a-login-input">
                <AInput
                  id="verify-code"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="a-input-plain a-verify-code"
                  placeholder="AUTH2~… ou FA-2026-0001"
                  value={input}
                  onChange={(ev) => setInput(ev.target.value)}
                />
                <span className="a-field-line" aria-hidden />
              </div>
              <p className="text-[10px] leading-relaxed text-a-fg-subtle">
                Le contenu complet du QR (AUTH1~… ou AUTH2~…) ou le numéro métier du
                document.
              </p>
            </div>
            <div className="a-login-field">
              <label
                htmlFor="verify-file"
                className="text-[10px] font-medium uppercase tracking-[0.14em] text-a-fg-subtle"
              >
                ou déposez le PDF émis
              </label>
              <input
                id="verify-file"
                type="file"
                accept="application/pdf"
                onChange={(ev) => setFile(ev.target.files?.[0] ?? null)}
                className="block w-full text-[11px] text-a-fg-subtle file:mr-3 file:rounded file:border-0 file:bg-a-surface-3 file:px-2 file:py-1 file:text-[11px] file:text-a-fg"
              />
              <p className="text-[10px] leading-relaxed text-a-fg-subtle">
                L&apos;empreinte SHA-256 du fichier est comparée au sceau
                enregistré (avec le QR ou le numéro saisi, sinon par empreinte).
              </p>
            </div>
          </div>
          {phase === "error" && apiError ? (
            <p
              className="border-l border-a-danger px-3 py-1 text-[10px] leading-relaxed text-a-danger-fg"
              role="alert"
            >
              {apiError}
            </p>
          ) : null}
          <AButton
            type="submit"
            className="a-login-cta w-full"
            disabled={busy || (!input.trim() && !file)}
          >
            {busy ? "Vérification…" : "Vérifier"}
          </AButton>
        </form>
      ) : null}

      {phase === "checking" ? (
        <p className="py-6 text-center text-[11px] text-a-fg-subtle">
          Vérification du sceau…
        </p>
      ) : null}

      {phase === "result" && report ? (
        <div className="a-login-card space-y-3">
          {status === "VALID" ? (
            <StatusRow
              icon={<BadgeCheck className="h-5 w-5" aria-hidden />}
              tone="ok"
              title={verificationKind === "uid" ? "Sceau enregistré" : "Document authentique"}
              detail={
                verificationKind === "file"
                  ? "Empreinte du PDF identique à un exemplaire scellé."
                  : verificationKind === "payload"
                    ? "Code signé vérifié. Déposez le PDF pour vérifier aussi son contenu."
                    : "Ce numéro figure au registre. Le numéro seul ne prouve pas l’authenticité du fichier."
              }
            />
          ) : null}
          {status === "VOIDED" ? (
            <StatusRow
              icon={<Ban className="h-5 w-5" aria-hidden />}
              tone="warn"
              title="Document annulé"
              detail="Le sceau existe mais ce document a été annulé (VOID)."
            />
          ) : null}
          {status === "SIGNATURE_INVALID" ? (
            <StatusRow
              icon={<ShieldAlert className="h-5 w-5" aria-hidden />}
              tone="danger"
              title="Signature non conforme"
              detail={
                verificationKind === "file"
                  ? "Le fichier ou le code fourni ne correspond pas au sceau enregistré."
                  : "Le code scanné ne correspond pas au document enregistré."
              }
            />
          ) : null}
          {status === "UNKNOWN" ? (
            <StatusRow
              icon={<FileQuestion className="h-5 w-5" aria-hidden />}
              tone="warn"
              title="Document inconnu"
              detail="Aucun document AUTHORITY enregistré avec ce code."
            />
          ) : null}
          {status === "UNVERIFIABLE" ? (
            <StatusRow
              icon={<FileQuestion className="h-5 w-5" aria-hidden />}
              tone="warn"
              title="Fichier non vérifiable"
              detail="Aucune empreinte exploitable n’est enregistrée pour ce document. Son authenticité ne peut pas être confirmée."
            />
          ) : null}
          {status === "AUTH_REQUIRED" ? (
            <StatusRow
              icon={<Lock className="h-5 w-5" aria-hidden />}
              tone="info"
              title="Vérification restreinte"
              detail="Connectez-vous avec un compte autorisé à lire les documents de cette société, puis relancez la vérification."
            />
          ) : null}

          {status && status !== "UNKNOWN" && status !== "AUTH_REQUIRED" ? (
            <dl className="space-y-2 text-[11px] leading-relaxed">
              <Row label="Type" value={docTypeLabel(report.docType ?? null)} />
              <Row
                label="Numéro"
                value={report.docNumber ?? "—"}
                mono
              />
              <Row
                label="Société"
                value={
                  report.company
                    ? `${report.company.legalName}${
                        report.company.code ? ` (${report.company.code})` : ""
                      }`
                    : "—"
                }
              />
              <Row
                label="Émis le"
                value={formatDate(report.issuedAt ?? null, intlTag)}
              />
              {report.fileMatch !== undefined ? (
                <Row
                  label="Empreinte fichier"
                  value={
                    report.fileMatch === true
                      ? "Identique"
                      : report.fileMatch === false
                        ? "Différente"
                        : "Non comparable"
                  }
                  mono
                />
              ) : null}
            </dl>
          ) : null}
          <AButton
            type="button"
            onClick={() => {
              setInput("");
              setFile(null);
              setReport(null);
              setApiError(null);
              setPhase("form");
            }}
          >
            Vérifier un autre document
          </AButton>
        </div>
      ) : null}
    </BrandLoginFrame>
  );
}

function StatusRow({
  icon,
  tone,
  title,
  detail,
}: {
  icon: React.ReactNode;
  tone: "ok" | "warn" | "danger" | "info";
  title: string;
  detail: string;
}) {
  const toneClass =
    tone === "ok"
      ? "text-a-accent"
      : tone === "danger"
        ? "text-a-danger-fg"
        : tone === "warn"
        ? "text-a-warning-fg"
        : "text-a-fg";
  return (
    <div className="flex items-start gap-3">
      <span className={toneClass}>{icon}</span>
      <div>
        <p className={`text-[12px] font-medium ${toneClass}`}>{title}</p>
        <p className="text-[10px] leading-relaxed text-a-fg-subtle">{detail}</p>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[10px] uppercase tracking-[0.14em] text-a-fg-subtle">
        {label}
      </dt>
      <dd className={mono ? "a-mono text-right" : "text-right text-a-fg"}>
        {value}
      </dd>
    </div>
  );
}
