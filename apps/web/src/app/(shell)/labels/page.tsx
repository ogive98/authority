"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3 } from "lucide-react";
import {
  APageBody,
  AScreenHeader,
  ASkeleton,
  ATabs,
  AFilterBar,
  AInput,
  AListUtilities,
  erpListDescription,
  ASoftTable,
  ASoftThead,
  ASoftTr,
  ASoftTh,
  ASoftTd,
  ABadge,
  AButton,
  ADrawer,
  AField,
  AFormSection,
  AEmptyState,
  AErrorState,
  AForbiddenState,
} from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDate, formatIntlDateTime } from "@/lib/i18n/format";
import { useSearchParams, useRouter } from "next/navigation";
import { DocumentActions } from "@/components/document-actions";
import { DocEditor, DocEditorLoadingFallback } from "@/components/editor/doc-editor";
import { useLicenseModuleKeys } from "@/hooks/use-license-modules";
import { licenseAllowsModule } from "@/lib/license-modules";
import { LabelEditor } from "./label-editor";
import { PrintTab } from "./print-tab";
import {
  fetchTemplates,
  createTemplate,
  renderLabel,
  fetchPrintLogs,
  type LblTemplate,
  type LblPrintLog,
} from "@/lib/labels";

type Tab = "templates" | "render" | "logs" | "print" | "editor";
const TABS = [
  { id: "print", label: "Impression" },
  { id: "editor", label: "Éditeur visuel" },
  { id: "templates", label: "Modèles" },
  { id: "render", label: "Rendu ZPL" },
  { id: "logs", label: "Historique" },
] as const;

type LoadState<T> =
  | { kind: "loading" }
  | { kind: "ok"; items: T[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function LabelsWorkspace() {
  const intl = useIntlLocale();
  const searchParams = useSearchParams();
  const router = useRouter();
  const requestedTab = searchParams.get("tab");
  const [tab, setTab] = useState<Tab>(
    requestedTab === "print" ||
      requestedTab === "render" ||
      requestedTab === "logs" ||
      requestedTab === "editor"
      ? requestedTab
      : "templates",
  );
  const [editorTemplateId, setEditorTemplateId] = useState<string | undefined>();
  const [editorMode, setEditorMode] = useState<"labels" | "documents">("labels");
  const [licenseReady, setLicenseReady] = useState(false);
  useEffect(() => setLicenseReady(true), []);
  const { moduleKeys: licenseKeys } = useLicenseModuleKeys();
  const documentsEditorLicensed =
    licenseReady && licenseAllowsModule(licenseKeys, "print") === true;
  const [editorReturnTo, setEditorReturnTo] = useState<string | null>(null);
  const returnParam = searchParams.get("returnTo");
  const returnTo =
    editorReturnTo ??
    (returnParam && returnParam.startsWith("/") && !returnParam.startsWith("//")
      ? returnParam
      : null);

  function goBack() {
    if (!returnTo) return;
    if (returnTo.startsWith("/labels")) {
      const target = new URLSearchParams(returnTo.split("?")[1] ?? "").get("tab");
      setEditorReturnTo(null);
      setTab(target === "print" ? "print" : "editor");
      return;
    }
    router.push(returnTo);
  }
  const [templates, setTemplates] = useState<LoadState<LblTemplate>>({ kind: "loading" });
  const [logs, setLogs] = useState<LoadState<LblPrintLog>>({ kind: "loading" });
  const [search, setSearch] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [tplForm, setTplForm] = useState({ code: "", name: "", zpl: "", widthMm: 0, heightMm: 0 });
  const [renderForm, setRenderForm] = useState({ templateId: "", lotId: "", printerName: "" });
  const [renderResult, setRenderResult] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setTemplates({ kind: "loading" });
    const res = await fetchTemplates();
    if (!res.ok) { setTemplates(res.status === 403 ? { kind: "forbidden", message: res.message } : { kind: "error", message: res.message }); return; }
    setTemplates({ kind: "ok", items: res.data });
  }, []);
  const loadLogs = useCallback(async () => {
    setLogs({ kind: "loading" });
    const res = await fetchPrintLogs();
    if (!res.ok) { setLogs(res.status === 403 ? { kind: "forbidden", message: res.message } : { kind: "error", message: res.message }); return; }
    setLogs({ kind: "ok", items: res.data });
  }, []);

  useEffect(() => { void loadTemplates(); void loadLogs(); }, [loadTemplates, loadLogs]);

  const count = tab === "templates" ? (templates.kind === "ok" ? templates.items.length : 0) : tab === "logs" ? (logs.kind === "ok" ? logs.items.length : 0) : 0;

  async function onCreateTemplate() {
    setBusy(true); setFormError(null);
    const res = await createTemplate({ code: tplForm.code, name: tplForm.name, zpl: tplForm.zpl, widthMm: tplForm.widthMm, heightMm: tplForm.heightMm });
    setBusy(false);
    if (!res.ok) { setFormError(res.message); return; }
    setDrawerOpen(false); setTplForm({ code: "", name: "", zpl: "", widthMm: 0, heightMm: 0 });
    void loadTemplates();
  }

  async function onRender() {
    if (!renderForm.templateId) return;
    setBusy(true); setFormError(null); setRenderResult(null);
    const res = await renderLabel({ templateId: renderForm.templateId, lotId: renderForm.lotId || undefined, printerName: renderForm.printerName || undefined });
    setBusy(false);
    if (!res.ok) { setFormError(res.message); return; }
    setRenderResult(res.data.zpl);
    void loadLogs();
  }

  const filteredTemplates = templates.kind === "ok" ? templates.items.filter((t) => !search || t.code.toLowerCase().includes(search.toLowerCase()) || t.name.toLowerCase().includes(search.toLowerCase())) : [];

  return (
    <>
      <AScreenHeader kicker="Étiquettes" title="Label Engine" description={tab === "print" ? "Étiquettes des commandes validées, file d'impression et agents TSC" : tab === "editor" ? (editorMode === "documents" && documentsEditorLicensed ? "Éditeur graphique : composez les feuilles documentaires (factures, bons, paie, caisse) et enregistrez-les pour les PDF" : "Éditeur visuel : fond préimprimé, champs au millimètre et calibration TSC") : erpListDescription(count, tab === "templates" ? "modèle" : tab === "logs" ? "impression" : "rendu")} primary={tab === "templates" ? <AButton onClick={() => { setFormError(null); setDrawerOpen(true); }}>Nouveau modèle</AButton> : undefined} more={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/analytics?tab=delivery"
            prefetch={false}
            className="inline-flex items-center gap-1 rounded-[var(--a-radius-pill)] border border-[color:var(--a-border-subtle)] bg-a-surface-2 px-2.5 py-1 text-sm font-medium text-a-fg transition-colors hover:bg-a-surface-3"
          >
            <BarChart3 className="size-3.5 text-a-accent" aria-hidden />
            Voir les statistiques
          </Link>
          {tab === "templates" && templates.kind === "ok" ? (
            <DocumentActions
              filename="modeles-etiquettes"
              rows={filteredTemplates.map((t) => ({
                code: t.code,
                nom: t.name,
                largeurMm: t.widthMm,
                hauteurMm: t.heightMm,
                actif: t.active ? "Oui" : "Non",
              }))}
              message={{
                title: "Étiquettes AUTHORITY",
                lines: filteredTemplates
                  .slice(0, 20)
                  .map(
                    (t) =>
                      `${t.code} · ${t.name} · ${t.widthMm}×${t.heightMm} mm · ${t.active ? "Actif" : "Inactif"}`,
                  ),
              }}
            />
          ) : null}
          {tab !== "templates" && logs.kind === "ok" ? (
            <DocumentActions
              filename="journal-impressions"
              rows={logs.items.map((l) => ({
                modele: l.templateId,
                lot: l.lotId ?? "",
                statut: l.status,
                imprimante: l.printerName ?? "",
                date: formatIntlDateTime(l.printedAt, intl),
              }))}
              message={{
                title: "Journal des impressions AUTHORITY",
                lines: logs.items
                  .slice(0, 20)
                  .map(
                    (l) =>
                      `${l.templateId.slice(0, 8)} · ${l.lotId ? l.lotId.slice(0, 8) : "—"} · ${l.status} · ${l.printerName ?? "—"}`,
                  ),
              }}
            />
          ) : null}
        </div>
      } />
      <APageBody>
        <ATabs items={TABS} value={tab} onValueChange={(id) => setTab(id as Tab)} variant="underline" ariaLabel="Onglets étiquettes" />
        {tab !== "print" && !(tab === "editor" && editorMode === "documents" && documentsEditorLicensed) ? (
          <AFilterBar search={<AInput placeholder="Rechercher…" aria-label="Rechercher" value={search} onChange={(e) => setSearch(e.target.value)} />} utilities={<AListUtilities />} />
        ) : null}
        {tab === "print" ? (
          <PrintTab
            onOpenEditor={(templateId) => {
              setEditorTemplateId(templateId);
              setEditorReturnTo("/labels?tab=print");
              setTab("editor");
            }}
          />
        ) : null}
        {tab === "editor" ? (
          <div className="space-y-3">
            {returnTo ? (
              <AButton variant="ghost" onClick={goBack}>
                <ArrowLeft className="size-4" aria-hidden />
                {returnTo.startsWith("/products/") ? "Retour à la fiche produit" : "Retour à l'impression"}
              </AButton>
            ) : null}
            {documentsEditorLicensed ? (
              <ATabs
                items={[
                  { id: "labels", label: "Étiquettes" },
                  { id: "documents", label: "Documents" },
                ]}
                value={editorMode}
                onValueChange={(id) =>
                  setEditorMode(id === "documents" ? "documents" : "labels")
                }
                variant="underline"
                ariaLabel="Éditeur graphique"
              />
            ) : null}
            {editorMode === "documents" && documentsEditorLicensed ? (
              <Suspense fallback={<DocEditorLoadingFallback />}>
                <DocEditor embedded />
              </Suspense>
            ) : (
              <LabelEditor
                initialTemplateId={
                  editorTemplateId ?? searchParams.get("templateId") ?? undefined
                }
              />
            )}
          </div>
        ) : null}
        {tab === "templates" && (
          templates.kind === "loading" ? <ASkeleton /> :
          templates.kind === "forbidden" ? <AForbiddenState message={templates.message} /> :
          templates.kind === "error" ? <AErrorState message="Erreur de chargement." retryable onRetry={loadTemplates} /> :
          templates.items.length === 0 ? <AEmptyState title="Aucun modèle" description="Créez un modèle d'étiquette ZPL." /> :
          <ASoftTable className="min-w-[48rem]">
            <ASoftThead><tr><ASoftTh>Code</ASoftTh><ASoftTh>Nom</ASoftTh><ASoftTh>Dimensions</ASoftTh><ASoftTh>Actif</ASoftTh></tr></ASoftThead>
            <tbody>{filteredTemplates.map((t) => (
              <ASoftTr key={t.id}>
                <ASoftTd className="a-mono font-medium">{t.code}</ASoftTd>
                <ASoftTd>{t.name}</ASoftTd>
                <ASoftTd className="a-mono a-tabular">{t.widthMm} × {t.heightMm} mm</ASoftTd>
                <ASoftTd><ABadge tone={t.active ? "success" : "neutral"}>{t.active ? "Oui" : "Non"}</ABadge></ASoftTd>
              </ASoftTr>
            ))}</tbody>
          </ASoftTable>
        )}
        {tab === "render" && (
          <div className="space-y-4">
            {formError ? <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">{formError}</p> : null}
            <div className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
              <h3 className="mb-3 text-[length:var(--a-text-sm)] font-medium">Rendu ZPL</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <AField label="ID template"><AInput value={renderForm.templateId} onChange={(e) => setRenderForm({ ...renderForm, templateId: e.target.value })} /></AField>
                <AField label="ID lot (optionnel)"><AInput value={renderForm.lotId} onChange={(e) => setRenderForm({ ...renderForm, lotId: e.target.value })} /></AField>
                <AField label="Imprimante"><AInput value={renderForm.printerName} onChange={(e) => setRenderForm({ ...renderForm, printerName: e.target.value })} /></AField>
              </div>
              <AButton onClick={() => void onRender()} disabled={busy} className="mt-2">{busy ? "Rendu…" : "Générer ZPL"}</AButton>
            </div>
            {renderResult ? (
              <div className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
                <h3 className="mb-2 text-[length:var(--a-text-sm)] font-medium">ZPL généré</h3>
                <pre className="a-mono max-h-[20rem] overflow-auto rounded-[var(--a-radius-sm)] bg-a-surface-3 p-3 text-[length:var(--a-text-xs)]">{renderResult}</pre>
              </div>
            ) : null}
          </div>
        )}
        {tab === "logs" && (
          logs.kind === "loading" ? <ASkeleton /> :
          logs.kind === "forbidden" ? <AForbiddenState message={logs.message} /> :
          logs.kind === "error" ? <AErrorState message="Erreur de chargement." retryable onRetry={loadLogs} /> :
          logs.items.length === 0 ? <AEmptyState title="Aucune impression" description="L'historique des impressions apparaîtra ici." /> :
          <ASoftTable className="min-w-[44rem]">
            <ASoftThead><tr><ASoftTh>Template</ASoftTh><ASoftTh>Lot</ASoftTh><ASoftTh>Statut</ASoftTh><ASoftTh>Imprimante</ASoftTh><ASoftTh>Date</ASoftTh></tr></ASoftThead>
            <tbody>{logs.kind === "ok" ? logs.items.filter((l) => !search || l.status.toLowerCase().includes(search.toLowerCase())).map((l) => (
              <ASoftTr key={l.id}>
                <ASoftTd className="a-mono">{l.templateId.slice(0, 8)}</ASoftTd>
                <ASoftTd className="a-mono">{l.lotId ? l.lotId.slice(0, 8) : "—"}</ASoftTd>
                <ASoftTd><ABadge tone={l.status === "SUCCESS" ? "success" : "warning"}>{l.status}</ABadge></ASoftTd>
                <ASoftTd>{l.printerName ?? "—"}</ASoftTd>
                <ASoftTd className="a-mono text-a-fg-subtle">{formatIntlDate(l.printedAt, intl)}</ASoftTd>
              </ASoftTr>
            )) : null}</tbody>
          </ASoftTable>
        )}
      </APageBody>
      <ADrawer open={drawerOpen} onOpenChange={setDrawerOpen} title="Nouveau modèle" description="Template d'étiquette ZPL" footer={
        <div className="flex flex-wrap justify-end gap-2">
          <AButton variant="secondary" onClick={() => setDrawerOpen(false)}>Annuler</AButton>
          <AButton onClick={() => void onCreateTemplate()} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</AButton>
        </div>
      }>
        <div className="space-y-5 p-4">
          {formError ? <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">{formError}</p> : null}
          <AFormSection title="Modèle">
            <AField label="Code"><AInput value={tplForm.code} onChange={(e) => setTplForm({ ...tplForm, code: e.target.value })} /></AField>
            <AField label="Nom"><AInput value={tplForm.name} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} /></AField>
            <AField label="ZPL"><AInput value={tplForm.zpl} onChange={(e) => setTplForm({ ...tplForm, zpl: e.target.value })} /></AField>
            <div className="grid grid-cols-2 gap-3">
              <AField label="Largeur (mm)"><AInput type="number" value={String(tplForm.widthMm)} onChange={(e) => setTplForm({ ...tplForm, widthMm: Number(e.target.value) || 0 })} /></AField>
              <AField label="Hauteur (mm)"><AInput type="number" value={String(tplForm.heightMm)} onChange={(e) => setTplForm({ ...tplForm, heightMm: Number(e.target.value) || 0 })} /></AField>
            </div>
          </AFormSection>
        </div>
      </ADrawer>
    </>
  );
}

export default function LabelsPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <Suspense fallback={<ASkeleton />}><LabelsWorkspace /></Suspense>
    </div>
  );
}
