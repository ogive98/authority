"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Braces,
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  FolderTree,
  Italic,
  LayoutTemplate,
  Loader2,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Signature,
  SquareSplitVertical,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  Columns3,
  Rows3,
} from "lucide-react";
import { APageBody, AScreenHeader, useAConfirm } from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlDateTime } from "@/lib/i18n/format";
import {
  BLOCK_TYPE_LABELS,
  DOC_LAYOUT_MAX_BLOCKS,
  DOC_LAYOUT_MAX_COLUMNS,
  DOC_LAYOUT_MAX_ROWS,
  DOC_PAGE_SIZES,
  fetchDocTemplates,
  newId,
  previewDocTemplateHtml,
  previewDocTemplatePdf,
  resetDocTemplate,
  saveDocTemplate,
  type DocBlock,
  type DocLayout,
  type DocPageSettings,
  type DocTemplateListItem,
  type DocTypeMeta,
} from "@/lib/doc-templates";

type Align = "left" | "center" | "right";

const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const;

function formatSaved(iso: string | null, locale: string): string {
  if (!iso) return "Modèle par défaut";
  return formatIntlDateTime(iso, locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function makeBlock(type: DocBlock["type"], meta: DocTypeMeta): DocBlock {
  const id = newId(type);
  switch (type) {
    case "heading":
      return { id, type: "heading", text: "Nouveau titre", level: 1, align: "left" };
    case "paragraph":
      return { id, type: "paragraph", html: "Saisissez votre texte ici…", align: "left" };
    case "divider":
      return { id, type: "divider" };
    case "spacer":
      return { id, type: "spacer", heightMm: 6 };
    case "fields":
      return {
        id,
        type: "fields",
        columns: 2,
        items: (meta.fields.slice(0, 4).length ? meta.fields.slice(0, 4) : [{ key: "champ", label: "Champ", sample: "" }]).map(
          (field) => ({ label: field.label, value: `{{${field.key}}}` }),
        ),
      };
    case "table":
      return {
        id,
        type: "table",
        source: "lines",
        columns: meta.lineColumns.length
          ? meta.lineColumns.slice(0, DOC_LAYOUT_MAX_COLUMNS).map((column) => ({
              key: column.key,
              label: column.label,
              align: column.align,
              widthPct: column.widthPct,
            }))
          : [
              { key: "label", label: "Libellé", align: "left" },
              { key: "value", label: "Valeur", align: "right" },
            ],
        rows: [["Exemple", "0,000"]],
        showHeader: true,
        striped: true,
      };
    case "signature":
      return {
        id,
        type: "signature",
        leftLabel: meta.signatureLeft || "Émis par",
        rightLabel: meta.signatureRight || "Client",
        note: "",
      };
  }
}

export function DocEditor({ embedded = false }: { embedded?: boolean }) {
  const intl = useIntlLocale();
  const [confirm, confirmElement] = useAConfirm();
  const [items, setItems] = useState<DocTemplateListItem[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [layout, setLayout] = useState<DocLayout | null>(null);
  const [name, setName] = useState("");
  const [active, setActive] = useState(true);
  const [isDefault, setIsDefault] = useState(true);
  const [version, setVersion] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [rightTab, setRightTab] = useState<"preview" | "page" | "variables">("preview");
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [history, setHistory] = useState<DocLayout[]>([]);
  const [future, setFuture] = useState<DocLayout[]>([]);
  const lastFieldRef = useRef<HTMLElement | null>(null);
  const lastSyncRef = useRef<(() => void) | null>(null);
  const previewSeq = useRef(0);

  const selectedItem = useMemo(
    () => items.find((item) => item.meta.docType === selectedType) ?? null,
    [items, selectedType],
  );
  const meta = selectedItem?.meta ?? null;

  const applyItem = useCallback((item: DocTemplateListItem) => {
    setSelectedType(item.meta.docType);
    setLayout(structuredClone(item.template.layoutJson));
    setName(item.template.name);
    setActive(item.template.active);
    setIsDefault(item.template.isDefault);
    setVersion(item.template.version);
    setUpdatedAt(item.template.updatedAt);
    setDirty(false);
    setHistory([]);
    setFuture([]);
    setActionError(null);
    setSelectedBlockId(item.template.layoutJson.blocks[0]?.id ?? null);
  }, []);

  const loadList = useCallback(async (preferred?: string) => {
    setLoading(true);
    setLoadError(null);
    const res = await fetchDocTemplates();
    setLoading(false);
    if (!res.ok) {
      setLoadError(res.message);
      return;
    }
    setItems(res.data.items);
    setDomains(res.data.domains);
    const first = res.data.items.find((item) => item.meta.docType === preferred) ?? res.data.items[0];
    if (first) applyItem(first);
  }, [applyItem]);

  useEffect(() => {
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commit = useCallback(
    (updater: (current: DocLayout) => DocLayout) => {
      setLayout((current) => {
        if (!current) return current;
        const next = updater(current);
        setHistory((stack) => [...stack.slice(-49), current]);
        setFuture([]);
        setDirty(true);
        return next;
      });
    },
    [],
  );

  const undo = () => {
    if (!history.length || !layout) return;
    const previous = history[history.length - 1];
    setHistory((stack) => stack.slice(0, -1));
    setFuture((stack) => [layout, ...stack].slice(0, 50));
    setLayout(previous);
    setDirty(true);
  };

  const redo = () => {
    if (!future.length || !layout) return;
    const next = future[0];
    setFuture((stack) => stack.slice(1));
    setHistory((stack) => [...stack.slice(-49), layout]);
    setLayout(next);
    setDirty(true);
  };

  useEffect(() => {
    if (!selectedType || !layout) return;
    const seq = ++previewSeq.current;
    setPreviewBusy(true);
    const timer = window.setTimeout(async () => {
      const res = await previewDocTemplateHtml(selectedType, layout);
      if (seq !== previewSeq.current) return;
      setPreviewBusy(false);
      if (!res.ok) {
        setPreviewError(res.message);
        return;
      }
      setPreviewError(null);
      setPreviewHtml(res.data.html);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [layout, selectedType]);

  const selectDocType = async (docType: string) => {
    if (docType === selectedType) return;
    if (dirty) {
      const ok = await confirm({
        risk: "destroy",
        title: "Modifications non enregistrées",
        consequence:
          "Le document en cours d’édition sera rechargé ; les modifications non enregistrées seront perdues.",
        confirmLabel: "Changer de document",
      });
      if (!ok) return;
    }
    const item = items.find((entry) => entry.meta.docType === docType);
    if (item) applyItem(item);
  };

  const patchBlock = (id: string, updater: (block: DocBlock) => DocBlock) => {
    commit((current) => ({
      ...current,
      blocks: current.blocks.map((block) => (block.id === id ? updater(block) : block)),
    }));
  };

  const addBlock = (type: DocBlock["type"]) => {
    if (!meta || !layout) return;
    if (layout.blocks.length >= DOC_LAYOUT_MAX_BLOCKS) {
      setActionError(`Limite de ${DOC_LAYOUT_MAX_BLOCKS} blocs atteinte.`);
      return;
    }
    const block = makeBlock(type, meta);
    commit((current) => ({ ...current, blocks: [...current.blocks, block] }));
    setSelectedBlockId(block.id);
  };

  const moveBlock = (id: string, direction: -1 | 1) => {
    commit((current) => {
      const index = current.blocks.findIndex((block) => block.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.blocks.length) return current;
      const blocks = [...current.blocks];
      [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
      return { ...current, blocks };
    });
  };

  const duplicateBlock = (id: string) => {
    commit((current) => {
      if (current.blocks.length >= DOC_LAYOUT_MAX_BLOCKS) return current;
      const index = current.blocks.findIndex((block) => block.id === id);
      if (index < 0) return current;
      const clone = { ...structuredClone(current.blocks[index]), id: newId(current.blocks[index].type) } as DocBlock;
      const blocks = [...current.blocks];
      blocks.splice(index + 1, 0, clone);
      return { ...current, blocks };
    });
  };

  const removeBlock = (id: string) => {
    commit((current) => ({
      ...current,
      blocks: current.blocks.filter((block) => block.id !== id),
    }));
    setSelectedBlockId((current) => (current === id ? null : current));
  };

  const patchPage = (patch: Partial<DocPageSettings>) => {
    commit((current) => ({ ...current, page: { ...current.page, ...patch } }));
  };

  const handleSave = async () => {
    if (!selectedType || !layout) return;
    setSaving(true);
    setActionError(null);
    const res = await saveDocTemplate(selectedType, { layoutJson: layout, name, active });
    setSaving(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    const saved = res.data;
    setItems((current) =>
      current.map((entry) => (entry.meta.docType === saved.meta.docType ? saved : entry)),
    );
    setLayout(structuredClone(saved.template.layoutJson));
    setIsDefault(false);
    setVersion(saved.template.version);
    setUpdatedAt(saved.template.updatedAt);
    setDirty(false);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1800);
  };

  const handleReset = async () => {
    if (!selectedType) return;
    const ok = await confirm({
      risk: "destroy",
      title: "Rétablir la feuille par défaut ?",
      consequence:
        "La feuille du document sera remplacée par le modèle par défaut ; les mises en page personnalisées seront perdues.",
      confirmLabel: "Rétablir",
    });
    if (!ok) return;
    setActionError(null);
    const res = await resetDocTemplate(selectedType);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    const reset = res.data;
    setItems((current) =>
      current.map((entry) => (entry.meta.docType === reset.meta.docType ? reset : entry)),
    );
    applyItem(reset);
  };

  const handlePdf = async () => {
    if (!selectedType || !layout) return;
    setPdfBusy(true);
    setActionError(null);
    const res = await previewDocTemplatePdf(selectedType, layout);
    setPdfBusy(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    const url = URL.createObjectURL(res.blob);
    window.open(url, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const trackField = (element: HTMLElement | null, sync?: () => void) => {
    if (!element) return;
    lastFieldRef.current = element;
    lastSyncRef.current = sync ?? null;
    (element as unknown as { __aSync?: () => void }).__aSync = sync;
  };

  const insertToken = (key: string) => {
    const token = `{{${key}}}`;
    const field = lastFieldRef.current;
    if (field && document.contains(field)) {
      field.focus();
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
        const start = field.selectionStart ?? field.value.length;
        const end = field.selectionEnd ?? field.value.length;
        const next = `${field.value.slice(0, start)}${token}${field.value.slice(end)}`;
        const setter = Object.getOwnPropertyDescriptor(
          field instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype,
          "value",
        )?.set;
        setter?.call(field, next);
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.setSelectionRange(start + token.length, start + token.length);
        lastSyncRef.current?.();
        return;
      }
      if (field.isContentEditable) {
        document.execCommand("insertText", false, token);
        lastSyncRef.current?.();
        return;
      }
    }
    setRightTab("variables");
    const block = layout?.blocks.find((entry) => entry.id === selectedBlockId);
    if (!block) return;
    if (block.type === "heading") patchBlock(block.id, () => ({ ...block, text: `${block.text}${token}` }));
    else if (block.type === "paragraph") patchBlock(block.id, () => ({ ...block, html: `${block.html}${token}` }));
  };

  const filteredItems = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      `${item.meta.label} ${item.meta.description} ${item.meta.domain} ${item.meta.docType}`
        .toLowerCase()
        .includes(needle),
    );
  }, [items, search]);

  const grouped = useMemo(() => {
    const order = domains.length ? domains : [...new Set(filteredItems.map((item) => item.meta.domain))];
    const map = new Map<string, DocTemplateListItem[]>();
    order.forEach((domain) => map.set(domain, []));
    filteredItems.forEach((item) => {
      const list = map.get(item.meta.domain) ?? [];
      list.push(item);
      map.set(item.meta.domain, list);
    });
    return [...map.entries()].filter(([, list]) => list.length > 0);
  }, [domains, filteredItems]);

  const selectedBlock = layout?.blocks.find((block) => block.id === selectedBlockId) ?? null;

  if (loading) {
    const body = (
      <div className="a-editor-loading">
        <Loader2 className="size-5 animate-spin" />
        Chargement de l’éditeur…
      </div>
    );
    if (embedded) return body;
    return (
      <APageBody>
        <AScreenHeader kicker="Édition documentaire" title="Éditeur graphique" description="Chargement des feuilles documentaires…" />
        {body}
      </APageBody>
    );
  }

  if (loadError) {
    const body = (
      <div className="a-editor-error" role="alert">
        <p>{loadError}</p>
        <button type="button" className="a-editor-btn" onClick={() => void loadList()}>
          Réessayer
        </button>
      </div>
    );
    if (embedded) return body;
    return (
      <APageBody>
        <AScreenHeader kicker="Édition documentaire" title="Éditeur graphique" description="Éditeur de feuilles documentaires par société." />
        {body}
      </APageBody>
    );
  }

  const headActions = (
    <div className="a-editor-head-actions">
      <button type="button" className="a-editor-btn" onClick={handlePdf} disabled={pdfBusy || !meta}>
        {pdfBusy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        Aperçu PDF
      </button>
      <button
        type="button"
        className="a-editor-btn a-editor-btn-primary"
        onClick={() => void handleSave()}
        disabled={saving || !dirty || !layout}
      >
        {saving ? <Loader2 className="size-4 animate-spin" /> : savedFlash ? <Check className="size-4" /> : <Save className="size-4" />}
        {savedFlash ? "Enregistré" : "Enregistrer"}
      </button>
    </div>
  );

  const editorContent = (
    <>
      {actionError ? (
        <div className="a-editor-error" role="alert">
          <p>{actionError}</p>
        </div>
      ) : null}

      <div className="a-editor-shell">
        <aside className="a-editor-pane a-editor-nav" aria-label="Documents">
          <div className="a-editor-pane-head">
            <FolderTree className="size-4" />
            <span>Documents</span>
            <span className="a-editor-count">{items.length}</span>
          </div>
          <div className="a-editor-search">
            <Search className="size-4" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher un document…"
              aria-label="Rechercher un document"
            />
          </div>
          <div className="a-editor-doc-list">
            {grouped.map(([domain, list]) => (
              <div key={domain} className="a-editor-domain">
                <div className="a-editor-domain-title">{domain}</div>
                {list.map((item) => {
                  const selected = item.meta.docType === selectedType;
                  return (
                    <button
                      key={item.meta.docType}
                      type="button"
                      onClick={() => void selectDocType(item.meta.docType)}
                      className={`a-editor-doc-item ${selected ? "is-active" : ""}`}
                      title={item.meta.description}
                    >
                      <span className="a-editor-doc-icon" style={{ color: selected ? "#fff" : item.meta.accent, background: selected ? item.meta.accent : `color-mix(in oklab, ${item.meta.accent} 12%, transparent)` }}>
                        <FileText className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="a-editor-doc-label">{item.meta.label}</span>
                        <span className="a-editor-doc-meta">
                          {item.template.isDefault ? "Par défaut" : `v${item.template.version} · personnalisée`}
                        </span>
                      </span>
                      {!item.template.isDefault ? <span className="a-editor-dot" aria-label="Personnalisée" /> : null}
                    </button>
                  );
                })}
              </div>
            ))}
            {grouped.length === 0 ? <p className="a-editor-empty">Aucun document trouvé.</p> : null}
          </div>
        </aside>

        <section className="a-editor-pane a-editor-main" aria-label="Zone d’édition">
          {meta && layout ? (
            <>
              <div className="a-editor-doc-head">
                <div className="min-w-0">
                  <div className="a-editor-doc-title-row">
                    <h2>{meta.label}</h2>
                    <span className="a-editor-chip">{meta.domain}</span>
                    <span className="a-editor-chip a-editor-chip-muted">
                      {isDefault ? "Feuille par défaut" : `Version ${version}`}
                    </span>
                    {dirty ? <span className="a-editor-chip a-editor-chip-warn">Modifié</span> : null}
                  </div>
                  <p className="a-editor-doc-desc">{meta.description}</p>
                </div>
                <div className="a-editor-name-field">
                  <label htmlFor="doc-template-name">Nom de la feuille</label>
                  <input
                    id="doc-template-name"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setDirty(true);
                    }}
                  />
                  <label className="a-editor-check">
                    <input type="checkbox" checked={active} onChange={(event) => { setActive(event.target.checked); setDirty(true); }} />
                    Utiliser cette feuille pour les PDF générés
                  </label>
                  <span className="a-editor-saved-at">Dernière sauvegarde : {formatSaved(updatedAt, intl)}</span>
                </div>
              </div>

              <div className="a-editor-toolbar" role="toolbar" aria-label="Insérer un bloc">
                <div className="a-editor-tool-group">
                  <button type="button" className="a-editor-tool" onClick={() => addBlock("heading")} title="Ajouter un titre">
                    <Type className="size-4" /> Titre
                  </button>
                  <button type="button" className="a-editor-tool" onClick={() => addBlock("paragraph")} title="Ajouter un paragraphe">
                    <LayoutTemplate className="size-4" /> Texte
                  </button>
                  <button type="button" className="a-editor-tool" onClick={() => addBlock("fields")} title="Ajouter des champs">
                    <Columns3 className="size-4" /> Champs
                  </button>
                  <button type="button" className="a-editor-tool" onClick={() => addBlock("table")} title="Ajouter un tableau">
                    <Table2 className="size-4" /> Tableau
                  </button>
                  <button type="button" className="a-editor-tool" onClick={() => addBlock("signature")} title="Ajouter une signature">
                    <Signature className="size-4" /> Signature
                  </button>
                </div>
                <div className="a-editor-tool-group">
                  <button type="button" className="a-editor-tool" onClick={() => addBlock("divider")} title="Ajouter un séparateur">
                    <Minus className="size-4" /> Séparateur
                  </button>
                  <button type="button" className="a-editor-tool" onClick={() => addBlock("spacer")} title="Ajouter un espace">
                    <SquareSplitVertical className="size-4" /> Espace
                  </button>
                </div>
                <div className="a-editor-tool-group a-editor-tool-right">
                  <button type="button" className="a-editor-icon-btn" onClick={undo} disabled={!history.length} title="Annuler">
                    <Undo2 className="size-4" />
                  </button>
                  <button type="button" className="a-editor-icon-btn" onClick={redo} disabled={!future.length} title="Rétablir">
                    <Redo2 className="size-4" />
                  </button>
                  <button type="button" className="a-editor-btn a-editor-btn-ghost" onClick={() => void handleReset()}>
                    <RotateCcw className="size-4" /> Feuille par défaut
                  </button>
                </div>
              </div>

              <div className="a-editor-canvas">
                {layout.blocks.length === 0 ? (
                  <div className="a-editor-empty-canvas">
                    <LayoutTemplate className="size-6" />
                    <p>Feuille vide. Ajoutez un titre, des champs ou un tableau depuis la barre d’outils.</p>
                  </div>
                ) : null}
                {layout.blocks.map((block, index) => (
                  <BlockCard
                    key={block.id}
                    block={block}
                    index={index}
                    total={layout.blocks.length}
                    selected={block.id === selectedBlockId}
                    accent={layout.page.accent}
                    onSelect={() => setSelectedBlockId(block.id)}
                    onMove={(direction) => moveBlock(block.id, direction)}
                    onDuplicate={() => duplicateBlock(block.id)}
                    onRemove={() => removeBlock(block.id)}
                    onPatch={(updater) => patchBlock(block.id, updater)}
                    trackField={trackField}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="a-editor-empty-canvas">
              <FileText className="size-6" />
              <p>Sélectionnez un document dans la liste de gauche.</p>
            </div>
          )}
        </section>

        <aside className="a-editor-pane a-editor-side" aria-label="Inspecteur et aperçu">
          <div className="a-editor-side-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={rightTab === "preview"} className={rightTab === "preview" ? "is-active" : ""} onClick={() => setRightTab("preview")}>
              <Eye className="size-4" /> Aperçu
            </button>
            <button type="button" role="tab" aria-selected={rightTab === "page"} className={rightTab === "page" ? "is-active" : ""} onClick={() => setRightTab("page")}>
              <Settings2 className="size-4" /> Page
            </button>
            <button type="button" role="tab" aria-selected={rightTab === "variables"} className={rightTab === "variables" ? "is-active" : ""} onClick={() => setRightTab("variables")}>
              <Braces className="size-4" /> Variables
            </button>
          </div>

          {rightTab === "preview" ? (
            <div className="a-editor-preview">
              <div className="a-editor-preview-bar">
                <span>{previewBusy ? "Mise à jour…" : "Aperçu en direct"}</span>
                {previewBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              </div>
              {previewError ? (
                <div className="a-editor-error" role="alert"><p>{previewError}</p></div>
              ) : null}
              <iframe
                title="Aperçu du document"
                className="a-editor-preview-frame"
                srcDoc={previewHtml}
                sandbox=""
              />
            </div>
          ) : null}

          {rightTab === "page" && layout ? (
            <PageSettingsPanel page={layout.page} onChange={patchPage} />
          ) : null}

          {rightTab === "variables" && meta ? (
            <div className="a-editor-variables">
              <p className="a-editor-hint">
                Cliquez sur une variable pour l’insérer dans le champ actif ou le bloc sélectionné.
              </p>
              <div className="a-editor-var-list">
                {meta.fields.map((field) => (
                  <button key={field.key} type="button" className="a-editor-var" onMouseDown={(event) => event.preventDefault()} onClick={() => insertToken(field.key)} title={field.sample}>
                    <span>{field.label}</span>
                    <code>{`{{${field.key}}}`}</code>
                  </button>
                ))}
              </div>
              {meta.lineColumns.length ? (
                <>
                  <div className="a-editor-var-title">Colonnes de lignes</div>
                  <div className="a-editor-var-list">
                    {meta.lineColumns.map((column) => (
                      <button key={column.key} type="button" className="a-editor-var" onMouseDown={(event) => event.preventDefault()} onClick={() => insertToken(`line.${column.key}`)} title={`${column.label} · ${column.sample}`}>
                        <span>{column.label}</span>
                        <code>{`{{line.${column.key}}}`}</code>
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          {selectedBlock ? (
            <div className="a-editor-quick-tip">
              <span>Bloc sélectionné : <strong>{BLOCK_TYPE_LABELS[selectedBlock.type]}</strong></span>
            </div>
          ) : null}
        </aside>
      </div>
      {confirmElement}
    </>
  );

  if (embedded) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
            Composez la feuille de chaque document généré par AUTHORITY — factures, bons, paie, caisse — puis enregistrez-la : elle est appliquée automatiquement au PDF.
          </p>
          {headActions}
        </div>
        {editorContent}
      </div>
    );
  }

  return (
    <APageBody>
      <AScreenHeader
        kicker="Édition documentaire"
        title="Éditeur graphique"
        description="Composez la feuille de chaque document généré par AUTHORITY — factures, bons, paie, caisse — puis enregistrez-la : elle est appliquée automatiquement au PDF."
        actions={headActions}
      />
      {editorContent}
    </APageBody>
  );
}

function BlockCard({
  block,
  index,
  total,
  selected,
  accent,
  onSelect,
  onMove,
  onDuplicate,
  onRemove,
  onPatch,
  trackField,
}: {
  block: DocBlock;
  index: number;
  total: number;
  selected: boolean;
  accent: string;
  onSelect: () => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onPatch: (updater: (block: DocBlock) => DocBlock) => void;
  trackField: (element: HTMLElement | null, sync?: () => void) => void;
}) {
  const setAlign = (align: Align) => {
    if (block.type === "heading" || block.type === "paragraph") {
      onPatch((current) => (current.type === block.type ? { ...current, align } : current));
    }
  };
  const runInline = (command: string) => {
    const field = lastEditable();
    if (!field) return;
    field.focus();
    document.execCommand(command, false);
    (field as unknown as { __aSync?: () => void }).__aSync?.();
  };
  const lastEditable = (): HTMLElement | null => {
    const active = document.activeElement;
    return active instanceof HTMLElement && active.isContentEditable ? active : null;
  };

  return (
    <article
      className={`a-editor-block ${selected ? "is-selected" : ""}`}
      onClick={onSelect}
      style={selected ? { borderColor: accent } : undefined}
    >
      <header className="a-editor-block-head">
        <span className="a-editor-block-type">
          <span className="a-editor-block-index">{index + 1}</span>
          {BLOCK_TYPE_LABELS[block.type]}
        </span>
        <span className="a-editor-block-actions">
          <button type="button" className="a-editor-icon-btn" disabled={index === 0} onClick={(event) => { event.stopPropagation(); onMove(-1); }} title="Monter">
            <ArrowUp className="size-3.5" />
          </button>
          <button type="button" className="a-editor-icon-btn" disabled={index === total - 1} onClick={(event) => { event.stopPropagation(); onMove(1); }} title="Descendre">
            <ArrowDown className="size-3.5" />
          </button>
          <button type="button" className="a-editor-icon-btn" onClick={(event) => { event.stopPropagation(); onDuplicate(); }} title="Dupliquer">
            <Copy className="size-3.5" />
          </button>
          <button type="button" className="a-editor-icon-btn a-editor-icon-danger" onClick={(event) => { event.stopPropagation(); onRemove(); }} title="Supprimer">
            <Trash2 className="size-3.5" />
          </button>
        </span>
      </header>

      {block.type === "heading" ? (
        <div className="a-editor-block-body">
          <div className="a-editor-inline-tools">
            <div className="a-editor-seg">
              {([1, 2, 3] as const).map((level) => (
                <button key={level} type="button" className={block.level === level ? "is-active" : ""} onClick={() => onPatch((current) => (current.type === "heading" ? { ...current, level } : current))} title={`Titre niveau ${level}`}>
                  H{level}
                </button>
              ))}
            </div>
            <div className="a-editor-seg">
              {(["left", "center", "right"] as const).map((align) => {
                const Icon = ALIGN_ICONS[align];
                return (
                  <button key={align} type="button" className={block.align === align ? "is-active" : ""} onClick={() => setAlign(align)} title={`Aligner ${align}`}>
                    <Icon className="size-3.5" />
                  </button>
                );
              })}
            </div>
            <label className="a-editor-color">
              Couleur
              <input
                type="color"
                value={block.color ?? accent}
                onChange={(event) => onPatch((current) => (current.type === "heading" ? { ...current, color: event.target.value } : current))}
              />
            </label>
            {block.color ? (
              <button type="button" className="a-editor-link" onClick={() => onPatch((current) => (current.type === "heading" ? { ...current, color: undefined } : current))}>
                Couleur accent
              </button>
            ) : null}
          </div>
          <input
            ref={(element) => trackField(element)}
            className={`a-editor-input a-editor-heading-input is-h${block.level}`}
            style={{ textAlign: block.align, color: block.color ?? accent }}
            value={block.text}
            onFocus={(event) => trackField(event.currentTarget)}
            onChange={(event) => onPatch((current) => (current.type === "heading" ? { ...current, text: event.target.value } : current))}
            placeholder="Titre du document"
            aria-label="Texte du titre"
          />
        </div>
      ) : null}

      {block.type === "paragraph" ? (
        <div className="a-editor-block-body">
          <div className="a-editor-inline-tools">
            <div className="a-editor-seg">
              <button type="button" className={block.bold ? "is-active" : ""} onMouseDown={(event) => event.preventDefault()} onClick={() => onPatch((current) => (current.type === "paragraph" ? { ...current, bold: current.bold ? undefined : true } : current))} title="Gras (bloc)">
                <Bold className="size-3.5" />
              </button>
              <button type="button" className={block.italic ? "is-active" : ""} onMouseDown={(event) => event.preventDefault()} onClick={() => onPatch((current) => (current.type === "paragraph" ? { ...current, italic: current.italic ? undefined : true } : current))} title="Italique (bloc)">
                <Italic className="size-3.5" />
              </button>
              <button type="button" className={block.underline ? "is-active" : ""} onMouseDown={(event) => event.preventDefault()} onClick={() => onPatch((current) => (current.type === "paragraph" ? { ...current, underline: current.underline ? undefined : true } : current))} title="Souligné (bloc)">
                <Underline className="size-3.5" />
              </button>
            </div>
            <div className="a-editor-seg">
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => runInline("bold")} title="Gras (sélection)">
                <Bold className="size-3.5" />
              </button>
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => runInline("italic")} title="Italique (sélection)">
                <Italic className="size-3.5" />
              </button>
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => runInline("underline")} title="Souligné (sélection)">
                <Underline className="size-3.5" />
              </button>
            </div>
            <div className="a-editor-seg">
              {(["left", "center", "right"] as const).map((align) => {
                const Icon = ALIGN_ICONS[align];
                return (
                  <button key={align} type="button" className={block.align === align ? "is-active" : ""} onClick={() => setAlign(align)} title={`Aligner ${align}`}>
                    <Icon className="size-3.5" />
                  </button>
                );
              })}
            </div>
            <label className="a-editor-inline-number">
              Taille
              <input
                type="number"
                min={7}
                max={36}
                step={1}
                value={block.size ?? 10}
                onChange={(event) => onPatch((current) => (current.type === "paragraph" ? { ...current, size: Number(event.target.value) || 10 } : current))}
              />
              pt
            </label>
            <label className="a-editor-color">
              Couleur
              <input
                type="color"
                value={block.color ?? "#141416"}
                onChange={(event) => onPatch((current) => (current.type === "paragraph" ? { ...current, color: event.target.value } : current))}
              />
            </label>
          </div>
          <div
            ref={(element) => trackField(element, () => {
              const current = element;
              if (!current) return;
              onPatch((entry) => (entry.type === "paragraph" && entry.html !== current.innerHTML ? { ...entry, html: current.innerHTML } : entry));
            })}
            className="a-editor-richtext"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Texte du paragraphe"
            style={{
              textAlign: block.align,
              fontWeight: block.bold ? 700 : undefined,
              fontStyle: block.italic ? "italic" : undefined,
              textDecoration: block.underline ? "underline" : undefined,
              fontSize: block.size ? `${block.size}pt` : undefined,
              color: block.color ?? undefined,
            }}
            onFocus={(event) => trackField(event.currentTarget)}
            onBlur={(event) => {
              const html = event.currentTarget.innerHTML;
              onPatch((current) => (current.type === "paragraph" && current.html !== html ? { ...current, html } : current));
            }}
            dangerouslySetInnerHTML={{ __html: block.html }}
          />
        </div>
      ) : null}

      {block.type === "divider" ? (
        <div className="a-editor-block-body">
          <hr className="a-editor-divider-preview" style={{ borderColor: accent }} />
        </div>
      ) : null}

      {block.type === "spacer" ? (
        <div className="a-editor-block-body">
          <div className="a-editor-spacer-preview" style={{ height: Math.min(block.heightMm * 2.2, 110) }} />
          <label className="a-editor-inline-number">
            Hauteur
            <input
              type="number"
              min={1}
              max={60}
              value={block.heightMm}
              onChange={(event) => onPatch((current) => (current.type === "spacer" ? { ...current, heightMm: Math.min(60, Math.max(1, Number(event.target.value) || 6)) } : current))}
            />
            mm
          </label>
        </div>
      ) : null}

      {block.type === "fields" ? (
        <div className="a-editor-block-body">
          <div className="a-editor-inline-tools">
            <div className="a-editor-seg">
              {([1, 2, 3] as const).map((columns) => (
                <button key={columns} type="button" className={block.columns === columns ? "is-active" : ""} onClick={() => onPatch((current) => (current.type === "fields" ? { ...current, columns } : current))}>
                  {columns} col.
                </button>
              ))}
            </div>
            <button type="button" className="a-editor-btn a-editor-btn-ghost" onClick={() => onPatch((current) => (current.type === "fields" ? { ...current, items: [...current.items, { label: "Nouveau champ", value: "" }] } : current))}>
              <Plus className="size-3.5" /> Champ
            </button>
          </div>
          <div className="a-editor-fields" style={{ gridTemplateColumns: `repeat(${block.columns}, minmax(0, 1fr))` }}>
            {block.items.map((item, itemIndex) => (
              <div key={itemIndex} className="a-editor-field-row">
                <input
                  className="a-editor-input"
                  value={item.label}
                  placeholder="Libellé"
                  aria-label={`Libellé du champ ${itemIndex + 1}`}
                  onChange={(event) => onPatch((current) => {
                    if (current.type !== "fields") return current;
                    const items = current.items.map((entry, idx) => (idx === itemIndex ? { ...entry, label: event.target.value } : entry));
                    return { ...current, items };
                  })}
                />
                <div className="a-editor-field-value">
                  <input
                    ref={(element) => trackField(element)}
                    className={`a-editor-input ${item.mono ? "a-mono" : ""}`}
                    value={item.value}
                    placeholder="Valeur ou {{variable}}"
                    aria-label={`Valeur du champ ${itemIndex + 1}`}
                    onFocus={(event) => trackField(event.currentTarget)}
                    onChange={(event) => onPatch((current) => {
                      if (current.type !== "fields") return current;
                      const items = current.items.map((entry, idx) => (idx === itemIndex ? { ...entry, value: event.target.value } : entry));
                      return { ...current, items };
                    })}
                  />
                  <label className="a-editor-check a-editor-check-compact" title="Police monospace">
                    <input
                      type="checkbox"
                      checked={Boolean(item.mono)}
                      onChange={(event) => onPatch((current) => {
                        if (current.type !== "fields") return current;
                        const items = current.items.map((entry, idx) => (idx === itemIndex ? { ...entry, mono: event.target.checked || undefined } : entry));
                        return { ...current, items };
                      })}
                    />
                    Mono
                  </label>
                  <button
                    type="button"
                    className="a-editor-icon-btn a-editor-icon-danger"
                    title="Supprimer le champ"
                    disabled={block.items.length <= 1}
                    onClick={() => onPatch((current) => (current.type === "fields" ? { ...current, items: current.items.filter((_, idx) => idx !== itemIndex) } : current))}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {block.type === "table" ? (
        <div className="a-editor-block-body">
          <div className="a-editor-inline-tools">
            <div className="a-editor-seg">
              <button type="button" className={block.source === "lines" ? "is-active" : ""} onClick={() => onPatch((current) => (current.type === "table" ? { ...current, source: "lines" } : current))} title="Lignes réelles du document">
                Lignes du document
              </button>
              <button type="button" className={block.source === "static" ? "is-active" : ""} onClick={() => onPatch((current) => (current.type === "table" ? { ...current, source: "static" } : current))} title="Tableau à saisie libre">
                Tableau statique
              </button>
            </div>
            <label className="a-editor-check a-editor-check-compact">
              <input type="checkbox" checked={block.showHeader} onChange={(event) => onPatch((current) => (current.type === "table" ? { ...current, showHeader: event.target.checked } : current))} />
              En-tête
            </label>
            <label className="a-editor-check a-editor-check-compact">
              <input type="checkbox" checked={Boolean(block.striped)} onChange={(event) => onPatch((current) => (current.type === "table" ? { ...current, striped: event.target.checked || undefined } : current))} />
              Lignes alternées
            </label>
            <button
              type="button"
              className="a-editor-btn a-editor-btn-ghost"
              disabled={block.columns.length >= DOC_LAYOUT_MAX_COLUMNS}
              onClick={() => onPatch((current) => (current.type === "table" ? { ...current, columns: [...current.columns, { key: `col${current.columns.length + 1}`, label: `Colonne ${current.columns.length + 1}`, align: "left" }] } : current))}
            >
              <Plus className="size-3.5" /> Colonne
            </button>
            {block.source === "static" ? (
              <button
                type="button"
                className="a-editor-btn a-editor-btn-ghost"
                disabled={(block.rows?.length ?? 0) >= DOC_LAYOUT_MAX_ROWS}
                onClick={() => onPatch((current) => (current.type === "table" ? { ...current, rows: [...current.rows, current.columns.map(() => "")] } : current))}
              >
                <Rows3 className="size-3.5" /> Ligne
              </button>
            ) : null}
          </div>

          <div className="a-editor-table-wrap">
            <table className="a-editor-table-grid">
              <thead>
                <tr>
                  {block.columns.map((column, colIndex) => (
                    <th key={`${column.key}-${colIndex}`}>
                      <div className="a-editor-col-head">
                        <input
                          value={column.label}
                          aria-label={`Libellé colonne ${colIndex + 1}`}
                          onChange={(event) => onPatch((current) => {
                            if (current.type !== "table") return current;
                            return { ...current, columns: current.columns.map((entry, idx) => (idx === colIndex ? { ...entry, label: event.target.value } : entry)) };
                          })}
                        />
                        <select
                          value={column.align}
                          aria-label={`Alignement colonne ${colIndex + 1}`}
                          onChange={(event) => onPatch((current) => {
                            if (current.type !== "table") return current;
                            return { ...current, columns: current.columns.map((entry, idx) => (idx === colIndex ? { ...entry, align: event.target.value as Align } : entry)) };
                          })}
                        >
                          <option value="left">G</option>
                          <option value="center">C</option>
                          <option value="right">D</option>
                        </select>
                        <button
                          type="button"
                          className="a-editor-icon-btn a-editor-icon-danger"
                          disabled={block.columns.length <= 1}
                          title="Supprimer la colonne"
                          onClick={() => onPatch((current) => {
                            if (current.type !== "table") return current;
                            return {
                              ...current,
                              columns: current.columns.filter((_, idx) => idx !== colIndex),
                              rows: current.rows.map((row) => row.filter((_, idx) => idx !== colIndex)),
                            };
                          })}
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                      <input
                        className="a-editor-col-key a-mono"
                        value={column.key}
                        aria-label={`Clé colonne ${colIndex + 1}`}
                        onChange={(event) => onPatch((current) => {
                          if (current.type !== "table") return current;
                          return { ...current, columns: current.columns.map((entry, idx) => (idx === colIndex ? { ...entry, key: event.target.value } : entry)) };
                        })}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              {block.source === "static" ? (
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {block.columns.map((column, colIndex) => (
                        <td key={`${column.key}-${colIndex}`}>
                          <input
                            value={row[colIndex] ?? ""}
                            aria-label={`Cellule ligne ${rowIndex + 1} colonne ${colIndex + 1}`}
                            onChange={(event) => onPatch((current) => {
                              if (current.type !== "table") return current;
                              return {
                                ...current,
                                rows: current.rows.map((entry, idx) =>
                                  idx === rowIndex ? current.columns.map((_, cIdx) => (cIdx === colIndex ? event.target.value : entry[cIdx] ?? "")) : entry,
                                ),
                              };
                            })}
                          />
                        </td>
                      ))}
                      <td className="a-editor-row-action">
                        <button
                          type="button"
                          className="a-editor-icon-btn a-editor-icon-danger"
                          title="Supprimer la ligne"
                          onClick={() => onPatch((current) => (current.type === "table" ? { ...current, rows: current.rows.filter((_, idx) => idx !== rowIndex) } : current))}
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ) : (
                <tbody>
                  <tr>
                    <td colSpan={block.columns.length + 1} className="a-editor-table-note">
                      Ce tableau reprend automatiquement les lignes du document généré. Utilisez les colonnes
                      <code>{`{{line.clé}}`}</code> dans le texte ou les champs — ex. clés : {block.columns.map((column) => column.key).join(", ") || "—"}.
                    </td>
                  </tr>
                </tbody>
              )}
            </table>
          </div>
        </div>
      ) : null}

      {block.type === "signature" ? (
        <div className="a-editor-block-body">
          <div className="a-editor-sign-grid">
            <label>
              Libellé gauche
              <input
                ref={(element) => trackField(element)}
                className="a-editor-input"
                value={block.leftLabel}
                onFocus={(event) => trackField(event.currentTarget)}
                onChange={(event) => onPatch((current) => (current.type === "signature" ? { ...current, leftLabel: event.target.value } : current))}
              />
            </label>
            <label>
              Libellé droite
              <input
                ref={(element) => trackField(element)}
                className="a-editor-input"
                value={block.rightLabel}
                onFocus={(event) => trackField(event.currentTarget)}
                onChange={(event) => onPatch((current) => (current.type === "signature" ? { ...current, rightLabel: event.target.value } : current))}
              />
            </label>
            <label className="a-editor-sign-note">
              Note (optionnelle)
              <input
                className="a-editor-input"
                value={block.note ?? ""}
                onChange={(event) => onPatch((current) => (current.type === "signature" ? { ...current, note: event.target.value || undefined } : current))}
              />
            </label>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function PageSettingsPanel({
  page,
  onChange,
}: {
  page: DocPageSettings;
  onChange: (patch: Partial<DocPageSettings>) => void;
}) {
  return (
    <div className="a-editor-page-settings">
      <div className="a-editor-setting-grid">
        <label>
          Format
          <select value={page.format} onChange={(event) => onChange({ format: event.target.value as DocPageSettings["format"] })}>
            <option value="A4">A4 (210 × 297 mm)</option>
            <option value="A5">A5 (148 × 210 mm)</option>
            <option value="LETTER">Letter (216 × 279 mm)</option>
          </select>
        </label>
        <label>
          Orientation
          <select value={page.orientation} onChange={(event) => onChange({ orientation: event.target.value as DocPageSettings["orientation"] })}>
            <option value="portrait">Portrait</option>
            <option value="landscape">Paysage</option>
          </select>
        </label>
        <label>
          Police
          <select value={page.font} onChange={(event) => onChange({ font: event.target.value as DocPageSettings["font"] })}>
            <option value="sans">Sans sérif</option>
            <option value="serif">Sérif</option>
          </select>
        </label>
        <label>
          Taille de base (pt)
          <input
            type="number"
            min={7}
            max={16}
            step={0.5}
            value={page.baseFontPt}
            onChange={(event) => onChange({ baseFontPt: Math.min(16, Math.max(7, Number(event.target.value) || 10)) })}
          />
        </label>
        <label>
          Couleur d’accent
          <span className="a-editor-color-row">
            <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(page.accent) ? page.accent : "#4d7c0f"} onChange={(event) => onChange({ accent: event.target.value })} />
            <input
              className="a-mono"
              value={page.accent}
              maxLength={7}
              onChange={(event) => {
                const value = event.target.value;
                if (/^#[0-9a-fA-F]{0,6}$/.test(value)) onChange({ accent: value });
              }}
            />
          </span>
        </label>
      </div>

      <div className="a-editor-setting-title">Marges (mm)</div>
      <div className="a-editor-margins">
        {([
          ["marginTopMm", "Haut"],
          ["marginRightMm", "Droite"],
          ["marginBottomMm", "Bas"],
          ["marginLeftMm", "Gauche"],
        ] as const).map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              min={4}
              max={40}
              value={page[key]}
              onChange={(event) => onChange({ [key]: Math.min(40, Math.max(4, Number(event.target.value) || 10)) } as Partial<DocPageSettings>)}
            />
          </label>
        ))}
      </div>

      <div className="a-editor-page-summary">
        <span>{DOC_PAGE_SIZES[page.format].widthMm} × {DOC_PAGE_SIZES[page.format].heightMm} mm</span>
        <span>{page.orientation === "portrait" ? "Portrait" : "Paysage"}</span>
        <span>Zone utile {(DOC_PAGE_SIZES[page.format].widthMm - page.marginLeftMm - page.marginRightMm).toFixed(0)} × {(DOC_PAGE_SIZES[page.format].heightMm - page.marginTopMm - page.marginBottomMm).toFixed(0)} mm</span>
      </div>
      <div className="a-editor-page-swatch" style={{ borderColor: page.accent }}>
        <span style={{ background: page.accent }} />
        Aperçu de l’accent
      </div>
    </div>
  );
}

export function DocEditorLoadingFallback() {
  return (
    <APageBody>
      <AScreenHeader kicker="Édition documentaire" title="Éditeur graphique" />
      <div className="a-editor-loading">
        <Loader2 className="size-5 animate-spin" />
        Chargement de l’éditeur…
      </div>
    </APageBody>
  );
}
