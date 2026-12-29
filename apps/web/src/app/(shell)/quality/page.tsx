"use client";
import { ModuleInsights } from "@/components/analytics/module-insights";

import { Suspense, useCallback, useEffect, useState } from "react";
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
  ADialog,
} from "@/components/a";
import { DocumentActions } from "@/components/document-actions";
import {
  fetchChecks,
  fetchNcrs,
  createCheck,
  createNcr,
  closeNcr,
  type QcCheck,
  type QuaNcr,
  type CheckTarget,
  type CheckResult,
  type NcrSeverity,
} from "@/lib/quality";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDate } from "@/lib/i18n/format";
import { softSelect } from "@/lib/d294-ui";

type Tab = "checks" | "ncr" | "holds";
const TABS = [
  { id: "checks", label: "Contrôles QC" },
  { id: "ncr", label: "NCR" },
  { id: "holds", label: "Lots bloqués" },
] as const;

type LoadState<T> =
  | { kind: "loading" }
  | { kind: "ok"; items: T[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

function toneForCheck(r: CheckResult) {
  return r === "PASSED" ? "success" : r === "FAILED" ? "danger" : "warning";
}
function toneForNcr(s: NcrSeverity) {
  return s === "CRITICAL" ? "danger" : s === "MAJOR" ? "warning" : "neutral";
}

function QualityWorkspace() {
  const locale = useIntlLocale();
  const [tab, setTab] = useState<Tab>("checks");
  const [checks, setChecks] = useState<LoadState<QcCheck>>({ kind: "loading" });
  const [ncrs, setNcrs] = useState<LoadState<QuaNcr>>({ kind: "loading" });
  const [search, setSearch] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [closeTarget, setCloseTarget] = useState<QuaNcr | null>(null);
  const [closeForm, setCloseForm] = useState({ closedBy: "", disposition: "" });
  const [closeError, setCloseError] = useState<string | null>(null);

  const [checkForm, setCheckForm] = useState({ target: "RECEIPT" as CheckTarget, targetId: "", lotId: "", result: "PENDING" as CheckResult, notes: "" });
  const [ncrForm, setNcrForm] = useState({ severity: "MINOR" as NcrSeverity, description: "", lotId: "" });

  const loadChecks = useCallback(async () => {
    setChecks({ kind: "loading" });
    const res = await fetchChecks();
    if (!res.ok) { setChecks(res.status === 403 ? { kind: "forbidden", message: res.message } : { kind: "error", message: res.message }); return; }
    setChecks({ kind: "ok", items: res.data });
  }, []);

  const loadNcrs = useCallback(async () => {
    setNcrs({ kind: "loading" });
    const res = await fetchNcrs();
    if (!res.ok) { setNcrs(res.status === 403 ? { kind: "forbidden", message: res.message } : { kind: "error", message: res.message }); return; }
    setNcrs({ kind: "ok", items: res.data });
  }, []);

  useEffect(() => { void loadChecks(); void loadNcrs(); }, [loadChecks, loadNcrs]);

  const count = tab === "checks" ? (checks.kind === "ok" ? checks.items.length : 0) : tab === "ncr" ? (ncrs.kind === "ok" ? ncrs.items.length : 0) : 0;

  async function onCreateCheck() {
    setBusy(true); setFormError(null);
    const res = await createCheck({ target: checkForm.target, targetId: checkForm.targetId, lotId: checkForm.lotId || undefined, result: checkForm.result, notes: checkForm.notes || undefined });
    setBusy(false);
    if (!res.ok) { setFormError(res.message); return; }
    setDrawerOpen(false); setCheckForm({ target: "RECEIPT", targetId: "", lotId: "", result: "PENDING", notes: "" });
    void loadChecks();
  }

  async function onCreateNcr() {
    setBusy(true); setFormError(null);
    const res = await createNcr({ severity: ncrForm.severity, description: ncrForm.description, lotId: ncrForm.lotId || undefined });
    setBusy(false);
    if (!res.ok) { setFormError(res.message); return; }
    setDrawerOpen(false); setNcrForm({ severity: "MINOR", description: "", lotId: "" });
    void loadNcrs();
  }

  function onCloseNcr(ncr: QuaNcr) {
    setCloseForm({ closedBy: "", disposition: "" });
    setCloseError(null);
    setCloseTarget(ncr);
  }

  async function submitCloseNcr() {
    if (!closeTarget) return;
    const closedBy = closeForm.closedBy.trim();
    const disposition = closeForm.disposition.trim();
    if (!closedBy || !disposition) {
      setCloseError("Responsable de clôture et disposition requis.");
      return;
    }
    setBusy(true);
    setCloseError(null);
    const res = await closeNcr(closeTarget.id, { disposition, closedBy });
    setBusy(false);
    if (!res.ok) {
      setCloseError(res.message);
      return;
    }
    setCloseTarget(null);
    void loadNcrs();
  }

  const filtered = <T extends { id: string }>(items: T[]): T[] => {
    if (!search) return items;
    return items.filter((i) => i.id.toLowerCase().includes(search.toLowerCase()));
  };

  const checkItems = checks.kind === "ok" ? filtered(checks.items) : [];
  const ncrItems = ncrs.kind === "ok" ? filtered(ncrs.items) : [];

  const docExport =
    tab === "checks"
      ? checks.kind === "ok"
        ? {
            filename: "controles-qualite",
            title: "Contrôles qualité AUTHORITY",
            rows: checkItems.map((c) => ({
              cible: c.target,
              cibleId: c.targetId,
              lot: c.lotId ?? "",
              resultat: c.result,
              notes: c.notes ?? "",
              controleur: c.checkedBy ?? "",
              date: formatIntlDate(c.createdAt, locale),
            })),
            lines: checkItems
              .slice(0, 20)
              .map(
                (c) =>
                  `${c.target} · ${c.result}${c.lotId ? ` · lot ${c.lotId.slice(0, 8)}` : ""} · ${formatIntlDate(c.createdAt, locale)}`,
              ),
          }
        : null
      : tab === "ncr"
        ? ncrs.kind === "ok"
          ? {
              filename: "non-conformites",
              title: "Non-conformités AUTHORITY",
              rows: ncrItems.map((n) => ({
                severite: n.severity,
                description: n.description,
                lot: n.lotId ?? "",
                statut: n.status,
                disposition: n.disposition ?? "",
                ouvertPar: n.openedBy ?? "",
                date: formatIntlDate(n.createdAt, locale),
              })),
              lines: ncrItems
                .slice(0, 20)
                .map(
                  (n) =>
                    `${n.severity} · ${n.status} · ${n.description}${n.lotId ? ` · lot ${n.lotId.slice(0, 8)}` : ""}`,
                ),
            }
          : null
        : null;

  return (
    <>
      <AScreenHeader
        kicker="Qualité"
        title="Contrôle qualité"
        description={erpListDescription(count, tab === "checks" ? "contrôle" : tab === "ncr" ? "NCR" : "lot bloqué")}
        primary={tab !== "holds" ? <AButton onClick={() => { setFormError(null); setDrawerOpen(true); }}>Déclarer</AButton> : undefined}
        more={
          docExport ? (
            <div className="flex flex-wrap items-center gap-2">
              <DocumentActions
                filename={docExport.filename}
                rows={docExport.rows}
                message={{ title: docExport.title, lines: docExport.lines }}
              />
            </div>
          ) : undefined
        }
      />
      <APageBody>
        <ModuleInsights module="quality" className="mb-4" />
        <ATabs items={TABS} value={tab} onValueChange={(id) => setTab(id as Tab)} variant="underline" ariaLabel="Onglets qualité" />
        <AFilterBar
          search={<AInput placeholder="Rechercher…" aria-label="Rechercher" value={search} onChange={(e) => setSearch(e.target.value)} />}
          utilities={<AListUtilities />}
        />
        {tab === "checks" && (
          checks.kind === "loading" ? <ASkeleton /> :
          checks.kind === "forbidden" ? <AForbiddenState message={checks.message} /> :
          checks.kind === "error" ? <AErrorState message="Erreur de chargement." retryable onRetry={loadChecks} /> :
          checks.items.length === 0 ? <AEmptyState title="Aucun contrôle" description="Créez un contrôle qualité pour commencer." /> :
          <ASoftTable className="min-w-[48rem]">
            <ASoftThead><tr><ASoftTh>Target</ASoftTh><ASoftTh>Résultat</ASoftTh><ASoftTh>Notes</ASoftTh><ASoftTh>Date</ASoftTh></tr></ASoftThead>
            <tbody>{filtered(checks.items).map((c) => (
              <ASoftTr key={c.id}>
                <ASoftTd className="a-mono">{c.target}</ASoftTd>
                <ASoftTd><ABadge tone={toneForCheck(c.result)}>{c.result}</ABadge></ASoftTd>
                <ASoftTd className="text-a-fg-muted">{c.notes ?? "—"}</ASoftTd>
                <ASoftTd className="a-mono text-a-fg-subtle">{formatIntlDate(c.createdAt, locale)}</ASoftTd>
              </ASoftTr>
            ))}</tbody>
          </ASoftTable>
        )}
        {tab === "ncr" && (
          ncrs.kind === "loading" ? <ASkeleton /> :
          ncrs.kind === "forbidden" ? <AForbiddenState message={ncrs.message} /> :
          ncrs.kind === "error" ? <AErrorState message="Erreur de chargement." retryable onRetry={loadNcrs} /> :
          ncrs.items.length === 0 ? <AEmptyState title="Aucune NCR" description="Aucune non-conformité enregistrée." /> :
          <ASoftTable className="min-w-[48rem]">
            <ASoftThead><tr><ASoftTh>Sévérité</ASoftTh><ASoftTh>Description</ASoftTh><ASoftTh>Statut</ASoftTh><ASoftTh>Disposition</ASoftTh><ASoftTh>Action</ASoftTh></tr></ASoftThead>
            <tbody>{filtered(ncrs.items).map((n) => (
              <ASoftTr key={n.id}>
                <ASoftTd><ABadge tone={toneForNcr(n.severity)}>{n.severity}</ABadge></ASoftTd>
                <ASoftTd>{n.description}</ASoftTd>
                <ASoftTd><ABadge tone={n.status === "CLOSED" ? "success" : "warning"}>{n.status}</ABadge></ASoftTd>
                <ASoftTd className="text-a-fg-muted">{n.disposition ?? "—"}</ASoftTd>
                <ASoftTd>{n.status !== "CLOSED" ? <AButton size="sm" variant="secondary" onClick={() => void onCloseNcr(n)}>Clôturer</AButton> : "—"}</ASoftTd>
              </ASoftTr>
            ))}</tbody>
          </ASoftTable>
        )}
        {tab === "holds" && (
          <AEmptyState title="Lots bloqués" description="Utilisez les contrôles QC pour bloquer/libérer des lots via l'API." />
        )}
      </APageBody>
      <ADrawer open={drawerOpen} onOpenChange={setDrawerOpen} title={tab === "checks" ? "Nouveau contrôle QC" : "Nouvelle NCR"} description="Déclaration qualité" footer={
        <div className="flex flex-wrap justify-end gap-2">
          <AButton variant="secondary" onClick={() => setDrawerOpen(false)}>Annuler</AButton>
          <AButton onClick={() => void (tab === "checks" ? onCreateCheck() : onCreateNcr())} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</AButton>
        </div>
      }>
        <div className="space-y-5 p-4">
          {formError ? <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">{formError}</p> : null}
          {tab === "checks" ? (
            <AFormSection title="Contrôle">
              <AField label="Cible"><select className={softSelect} value={checkForm.target} onChange={(e) => setCheckForm({ ...checkForm, target: e.target.value as CheckTarget })}><option value="RECEIPT">Réception</option><option value="PRODUCTION">Production</option></select></AField>
              <AField label="ID cible"><AInput value={checkForm.targetId} onChange={(e) => setCheckForm({ ...checkForm, targetId: e.target.value })} placeholder="ID du document" /></AField>
              <AField label="ID lot (optionnel)"><AInput value={checkForm.lotId} onChange={(e) => setCheckForm({ ...checkForm, lotId: e.target.value })} /></AField>
              <AField label="Résultat"><select className={softSelect} value={checkForm.result} onChange={(e) => setCheckForm({ ...checkForm, result: e.target.value as CheckResult })}><option value="PENDING">En attente</option><option value="PASSED">Conforme</option><option value="FAILED">Non conforme</option></select></AField>
              <AField label="Notes"><AInput value={checkForm.notes} onChange={(e) => setCheckForm({ ...checkForm, notes: e.target.value })} /></AField>
            </AFormSection>
          ) : (
            <AFormSection title="Non-conformité">
              <AField label="Sévérité"><select className={softSelect} value={ncrForm.severity} onChange={(e) => setNcrForm({ ...ncrForm, severity: e.target.value as NcrSeverity })}><option value="MINOR">Mineure</option><option value="MAJOR">Majeure</option><option value="CRITICAL">Critique</option></select></AField>
              <AField label="Description"><AInput value={ncrForm.description} onChange={(e) => setNcrForm({ ...ncrForm, description: e.target.value })} /></AField>
              <AField label="ID lot (optionnel)"><AInput value={ncrForm.lotId} onChange={(e) => setNcrForm({ ...ncrForm, lotId: e.target.value })} /></AField>
            </AFormSection>
          )}
        </div>
      </ADrawer>
      <ADialog
        open={closeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCloseTarget(null);
        }}
        title="Clôturer la NCR"
        description={closeTarget?.description}
        size="sm"
        loading={busy}
        footer={
          <>
            <AButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setCloseTarget(null)}
            >
              Annuler
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void submitCloseNcr()}
            >
              Clôturer
            </AButton>
          </>
        }
      >
        <div className="space-y-3">
          {closeError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {closeError}
            </p>
          ) : null}
          <AField label="Responsable de clôture" htmlFor="ncr-close-by">
            <AInput
              id="ncr-close-by"
              value={closeForm.closedBy}
              onChange={(e) =>
                setCloseForm({ ...closeForm, closedBy: e.target.value })
              }
              placeholder="ID du responsable"
              autoComplete="off"
            />
          </AField>
          <AField label="Disposition" htmlFor="ncr-close-disposition">
            <AInput
              id="ncr-close-disposition"
              value={closeForm.disposition}
              onChange={(e) =>
                setCloseForm({ ...closeForm, disposition: e.target.value })
              }
              placeholder="rebut, reclassification, retour fournisseur"
              autoComplete="off"
            />
          </AField>
        </div>
      </ADialog>
    </>
  );
}

export default function QualityPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <Suspense fallback={<ASkeleton />}><QualityWorkspace /></Suspense>
    </div>
  );
}
