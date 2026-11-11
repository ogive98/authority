"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ABadge,
  AButton,
  ADialog,
  AEmptyState,
  AField,
  AInput,
  ASkeleton,
} from "@/components/a";
import { softSelect } from "@/lib/d294-ui";
import { fetchProducts, type Product } from "@/lib/products";
import * as print from "@/lib/print";

const PAPERS: Record<string, string> = {
  productionDate: "Date de production",
  dlc: "DLC",
  netWeight: "Poids net (GR)",
  lotCode: "N° de lot",
  text: "Texte libre",
};

function todayIso(offsetDays = 0): string {
  const now = new Date();
  const date = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays),
  );
  return date.toISOString().slice(0, 10);
}

function frDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

function fillSample(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) =>
    values[key] ?? "",
  );
}

let elementSeq = 0;
function newElement(kind: print.LayoutElementKind, widthMm: number, heightMm: number): print.LayoutElement {
  elementSeq += 1;
  const base = {
    id: `el-${Date.now()}-${elementSeq}`,
    kind,
    suffix: null,
    suffixRtl: false,
    suffixGapMm: 1.2,
    widthMm: null,
    fontSizeMm: 3,
    bold: true,
    italic: false,
    align: "left" as const,
    rotationDeg: 0 as const,
    lineHeight: 1.2,
    font: "sans" as const,
    yMm: Math.round(heightMm / 2),
    xMm: Math.round(widthMm / 4),
  };
  switch (kind) {
    case "productionDate":
      return { ...base, text: "Date prod.:{{productionDate}}" };
    case "dlc":
      return { ...base, text: "DLC:{{dlc}}", yMm: base.yMm + 8 };
    case "netWeight":
      return { ...base, text: "Poids net", suffix: "GR {{netWeight}}", suffixGapMm: 3, fontSizeMm: 3.2 };
    case "lotCode":
      return { ...base, text: "Lot:{{lotCode}}" };
    default:
      return { ...base, text: "Texte libre", bold: false };
  }
}

export function LabelEditor({
  initialTemplateId,
}: {
  initialTemplateId?: string;
}) {
  const [templates, setTemplates] = useState<print.PrintTemplate[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [layout, setLayout] = useState<print.LabelLayout>({ version: 1, elements: [] });
  const [selectedElement, setSelectedElement] = useState<string | null>(null);
  const [calibration, setCalibration] = useState({
    rotationDeg: "0",
    offsetXmm: "0",
    offsetYmm: "0",
    scalePercent: "100",
  });
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pxPerMm, setPxPerMm] = useState(4);
  const [bgVersion, setBgVersion] = useState(0);
  const [newOpen, setNewOpen] = useState(false);
  const [newModel, setNewModel] = useState({
    code: "",
    name: "",
    widthMm: "99",
    heightMm: "99",
  });
  const [dragging, setDragging] = useState(false);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    elX: number;
    elY: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const template = useMemo(
    () => templates.find((item) => item.id === selectedId) ?? null,
    [templates, selectedId],
  );
  const product = useMemo(
    () =>
      template?.productId
        ? products.find((item) => item.id === template.productId) ?? null
        : null,
    [template, products],
  );
  const widthMm = template?.widthMm ?? 100;
  const heightMm = template?.heightMm ?? 100;

  const samples = useMemo(() => {
    const production = todayIso();
    const dlc = todayIso(8);
    return {
      productionDate: frDate(production),
      packDate: frDate(production),
      dlc: frDate(dlc),
      today: frDate(production),
      netWeight: String(product?.netWeightG ?? 200),
      lotCode: "LOT-DEMO",
      productName: product?.name ?? "Produit",
      productSku: product?.sku ?? "SKU",
    };
  }, [product]);

  const load = useCallback(async () => {
    setState("loading");
    const [templatesRes, productsRes] = await Promise.all([
      print.fetchPrintTemplates(),
      fetchProducts(),
    ]);
    if (!templatesRes.ok) {
      setState("error");
      setError(templatesRes.message);
      return;
    }
    setTemplates(templatesRes.data);
    if (productsRes.ok) setProducts(productsRes.data.items);
    setState("ok");
    setError(null);
    setSelectedId((current) => {
      if (current && templatesRes.data.some((item) => item.id === current)) {
        return current;
      }
      if (
        initialTemplateId &&
        templatesRes.data.some((item) => item.id === initialTemplateId)
      ) {
        return initialTemplateId;
      }
      return templatesRes.data[0]?.id ?? "";
    });
  }, [initialTemplateId]);

  const applyTemplate = useCallback((next: print.PrintTemplate) => {
    setLayout(
      next.layoutJson
        ? {
            version: 1,
            elements: next.layoutJson.elements.map((element) => ({ ...element })),
          }
        : { version: 1, elements: [] },
    );
    setCalibration({
      rotationDeg: String(next.rotationDeg),
      offsetXmm: String(next.offsetXmm),
      offsetYmm: String(next.offsetYmm),
      scalePercent: String(next.scalePercent),
    });
    setSelectedElement(null);
    setDirty(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = template;
  useEffect(() => {
    if (selected) applyTemplate(selected);
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0) setPxPerMm(width / widthMm);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [widthMm, state]);

  useEffect(() => {
    if (!dragging) return;
    const move = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = (event.clientX - drag.startX) / pxPerMm;
      const dy = (event.clientY - drag.startY) / pxPerMm;
      setLayout((current) => ({
        ...current,
        elements: current.elements.map((element) =>
          element.id === drag.id
            ? {
                ...element,
                xMm: Math.round(Math.max(0, Math.min(widthMm, drag.elX + dx)) * 10) / 10,
                yMm: Math.round(Math.max(0, Math.min(heightMm, drag.elY + dy)) * 10) / 10,
              }
            : element,
        ),
      }));
      setDirty(true);
    };
    const up = () => {
      dragRef.current = null;
      setDragging(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [dragging, pxPerMm, widthMm, heightMm]);

  function patchElement(id: string, patch: Partial<print.LayoutElement>) {
    setLayout((current) => ({
      ...current,
      elements: current.elements.map((element) =>
        element.id === id ? { ...element, ...patch } : element,
      ),
    }));
    setDirty(true);
  }

  function addElement(kind: print.LayoutElementKind) {
    const element = newElement(kind, widthMm, heightMm);
    setLayout((current) => ({
      ...current,
      elements: [...current.elements, element],
    }));
    setSelectedElement(element.id);
    setDirty(true);
  }

  function removeElement(id: string) {
    setLayout((current) => ({
      ...current,
      elements: current.elements.filter((element) => element.id !== id),
    }));
    if (selectedElement === id) setSelectedElement(null);
    setDirty(true);
  }

  async function save(): Promise<boolean> {
    if (!template) return false;
    setBusy("save");
    setError(null);
    setNotice(null);
    const res = await print.updatePrintTemplate(template.id, {
      layoutJson: layout,
      rotationDeg: Number(calibration.rotationDeg) || 0,
      offsetXmm: Number(calibration.offsetXmm) || 0,
      offsetYmm: Number(calibration.offsetYmm) || 0,
      scalePercent: Number(calibration.scalePercent) || 100,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return false;
    }
    setDirty(false);
    setNotice("Modèle enregistré.");
    await load();
    return true;
  }

  async function onTestPrint() {
    if (!template) return;
    const saved = await save();
    if (!saved) return;
    setBusy("test");
    setNotice(null);
    const res = await print.createPrintJob({
      templateId: template.id,
      productId: template.productId ?? undefined,
      copies: 1,
      productionDate: todayIso(),
      dlc: todayIso(8),
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice(`Impression test envoyée (${template.code}).`);
  }

  async function onUploadBackground(file: File | null) {
    if (!template || !file) return;
    setBusy("background");
    setError(null);
    setNotice(null);
    const res = await print.uploadTemplateBackground(template.id, file);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setBgVersion((value) => value + 1);
    setNotice("Fond de repère chargé — il ne sera pas imprimé.");
    await load();
  }

  async function onClearBackground() {
    if (!template) return;
    setBusy("background");
    setError(null);
    const res = await print.deleteTemplateBackground(template.id);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setBgVersion((value) => value + 1);
    setNotice("Fond de repère retiré.");
    await load();
  }

  async function onCreateModel() {
    setBusy("create");
    setError(null);
    const res = await print.createPrintTemplate({
      code: newModel.code.trim().toUpperCase(),
      name: newModel.name.trim(),
      widthMm: Number(newModel.widthMm) || 99,
      heightMm: Number(newModel.heightMm) || 99,
    });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNewOpen(false);
    setNewModel({ code: "", name: "", widthMm: "99", heightMm: "99" });
    await load();
    setSelectedId(res.data.id);
    setNotice("Modèle créé — chargez l'étiquette préimprimée puis placez les champs.");
  }

  if (state === "loading") return <ASkeleton />;
  if (state === "error") {
    return <AEmptyState title="Éditeur indisponible" description={error ?? "Erreur de chargement."} />;
  }
  if (templates.length === 0) {
    return (
      <AEmptyState
        title="Aucun modèle"
        description="Créez un modèle pour ouvrir l'éditeur visuel."
      />
    );
  }

  const current = layout.elements.find((element) => element.id === selectedElement) ?? null;
  const backgroundSrc =
    template?.hasBackground && template
      ? `${print.templateBackgroundUrl(template.id, `${template.updatedAt}-${bgVersion}`)}`
      : null;

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-[var(--a-radius-md)] bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
          {notice}
        </p>
      ) : null}

      <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
        <div className="flex flex-wrap items-end gap-2">
          <AField label="Modèle à modifier">
            <select
              className={softSelect}
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
              aria-label="Choisir le modèle"
            >
              {templates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} · {item.name}
                </option>
              ))}
            </select>
          </AField>
          <AButton variant="secondary" onClick={() => setNewOpen(true)}>
            Nouveau modèle
          </AButton>
          <div className="ml-auto flex items-center gap-2">
            {dirty ? <ABadge tone="warning">Modifications non enregistrées</ABadge> : null}
            <AButton variant="secondary" onClick={() => template && applyTemplate(template)} disabled={!dirty}>
              Annuler
            </AButton>
            <AButton onClick={() => void save()} disabled={busy !== null}>
              {busy === "save" ? "Enregistrement…" : "Enregistrer"}
            </AButton>
            <AButton variant="secondary" onClick={() => void onTestPrint()} disabled={busy !== null}>
              {busy === "test" ? "Envoi…" : "Imprimer un test"}
            </AButton>
          </div>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[length:var(--a-text-sm)] font-medium">
                Aperçu au millimètre
              </h3>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                {widthMm} × {heightMm} mm · glissez les champs sur le fond de repère
              </p>
            </div>
            {template?.hasBackground ? (
              <ABadge tone="info">Fond de repère — non imprimé</ABadge>
            ) : (
              <ABadge tone="neutral">Sans fond préimprimé</ABadge>
            )}
          </div>

          <div className="mx-auto w-full max-w-[34rem]">
            <div
              ref={canvasRef}
              className="relative overflow-hidden rounded-[var(--a-radius-sm)] border border-a-stroke bg-white shadow-sm"
              style={{
                aspectRatio: `${widthMm} / ${heightMm}`,
                backgroundImage:
                  "linear-gradient(to right, rgba(0,0,0,.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,.05) 1px, transparent 1px)",
                backgroundSize: `${10 * pxPerMm}px ${10 * pxPerMm}px`,
              }}
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) setSelectedElement(null);
              }}
            >
              {backgroundSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={backgroundSrc}
                  alt="Étiquette préimprimée (repère)"
                  className="pointer-events-none absolute inset-0 h-full w-full select-none"
                  style={{ objectFit: "fill" }}
                />
              ) : null}
              {layout.elements.map((element) => {
                const isSelected = element.id === selectedElement;
                const style: CSSProperties = {
                  position: "absolute",
                  left: element.xMm * pxPerMm,
                  top: element.yMm * pxPerMm,
                  width: element.widthMm ? element.widthMm * pxPerMm : undefined,
                  fontSize: element.fontSizeMm * pxPerMm,
                  lineHeight: element.lineHeight,
                  fontWeight: element.bold ? 700 : 400,
                  fontStyle: element.italic ? "italic" : "normal",
                  textAlign: element.align,
                  fontFamily:
                    element.font === "serif"
                      ? "Georgia, 'Times New Roman', serif"
                      : "Tahoma, Arial, sans-serif",
                  transform: element.rotationDeg
                    ? `rotate(${element.rotationDeg}deg)`
                    : undefined,
                  transformOrigin: "0 0",
                  whiteSpace: element.widthMm ? "normal" : "nowrap",
                  color: "#111",
                  cursor: "move",
                  userSelect: "none",
                  touchAction: "none",
                  outline: isSelected
                    ? "1.5px solid var(--a-accent, #2563eb)"
                    : "1px dashed rgba(0,0,0,.18)",
                  outlineOffset: 2,
                };
                return (
                  <div
                    key={element.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Champ ${element.id}`}
                    style={style}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setSelectedElement(element.id);
                      dragRef.current = {
                        id: element.id,
                        startX: event.clientX,
                        startY: event.clientY,
                        elX: element.xMm,
                        elY: element.yMm,
                      };
                      setDragging(true);
                    }}
                  >
                    {fillSample(element.text, samples)}
                    {element.suffix ? (
                      <span
                        style={{
                          marginLeft: element.suffixGapMm * pxPerMm,
                          direction: element.suffixRtl ? "rtl" : undefined,
                          unicodeBidi: element.suffixRtl ? "isolate" : undefined,
                        }}
                      >
                        {fillSample(element.suffix, samples)}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-center text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Grille 10 mm · le fond de repère ne sort jamais sur le papier
            </p>
          </div>
        </section>

        <aside className="space-y-4">
          <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
            <h3 className="text-[length:var(--a-text-sm)] font-medium">Étiquette préimprimée</h3>
            <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
              PNG, JPEG ou WebP — sert uniquement de repère visuel.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => {
                void onUploadBackground(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <AButton
                variant="secondary"
                onClick={() => fileRef.current?.click()}
                disabled={busy !== null}
              >
                {template?.hasBackground ? "Remplacer l'image" : "Charger l'image"}
              </AButton>
              {template?.hasBackground ? (
                <AButton variant="ghost" onClick={() => void onClearBackground()} disabled={busy !== null}>
                  Retirer
                </AButton>
              ) : null}
            </div>
          </section>

          <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
            <h3 className="text-[length:var(--a-text-sm)] font-medium">Champs</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {(Object.keys(PAPERS) as print.LayoutElementKind[]).map((kind) => (
                <AButton key={kind} variant="secondary" onClick={() => addElement(kind)}>
                  + {PAPERS[kind]}
                </AButton>
              ))}
            </div>
            <ul className="mt-3 space-y-1">
              {layout.elements.length === 0 ? (
                <li className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  Aucun champ — ajoutez la date, la DLC ou le poids.
                </li>
              ) : null}
              {layout.elements.map((element) => (
                <li key={element.id}>
                  <button
                    type="button"
                    className={`w-full rounded-[var(--a-radius-sm)] px-2 py-1 text-left text-[length:var(--a-text-xs)] ${
                      element.id === selectedElement
                        ? "bg-a-surface-3 font-medium"
                        : "hover:bg-a-surface-2"
                    }`}
                    onClick={() => setSelectedElement(element.id)}
                  >
                    {PAPERS[element.kind]} · {element.xMm}/{element.yMm} mm
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {current ? (
            <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[length:var(--a-text-sm)] font-medium">Réglages du champ</h3>
                <AButton variant="ghost" onClick={() => removeElement(current.id)}>
                  Supprimer
                </AButton>
              </div>
              <div className="mt-2 space-y-3">
                <AField label="Texte ({{productionDate}}, {{dlc}}, {{netWeight}}, {{lotCode}})">
                  <AInput
                    value={current.text}
                    onChange={(event) => patchElement(current.id, { text: event.target.value })}
                  />
                </AField>
                <AField label="Suffixe (facultatif)">
                  <AInput
                    value={current.suffix ?? ""}
                    onChange={(event) =>
                      patchElement(current.id, { suffix: event.target.value || null })
                    }
                  />
                </AField>
                <label className="flex items-center gap-2 text-[length:var(--a-text-xs)]">
                  <input
                    type="checkbox"
                    checked={current.suffixRtl}
                    onChange={(event) => patchElement(current.id, { suffixRtl: event.target.checked })}
                  />
                  Suffixe de droite à gauche (arabe)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <AField label="X (mm)">
                    <AInput
                      type="number"
                      step="0.1"
                      value={String(current.xMm)}
                      onChange={(event) => patchElement(current.id, { xMm: Number(event.target.value) || 0 })}
                    />
                  </AField>
                  <AField label="Y (mm)">
                    <AInput
                      type="number"
                      step="0.1"
                      value={String(current.yMm)}
                      onChange={(event) => patchElement(current.id, { yMm: Number(event.target.value) || 0 })}
                    />
                  </AField>
                  <AField label="Largeur (mm)">
                    <AInput
                      type="number"
                      step="0.1"
                      value={current.widthMm == null ? "" : String(current.widthMm)}
                      placeholder="auto"
                      onChange={(event) =>
                        patchElement(current.id, {
                          widthMm: event.target.value ? Number(event.target.value) : null,
                        })
                      }
                    />
                  </AField>
                  <AField label="Taille (mm)">
                    <AInput
                      type="number"
                      step="0.1"
                      value={String(current.fontSizeMm)}
                      onChange={(event) =>
                        patchElement(current.id, { fontSizeMm: Number(event.target.value) || 1 })
                      }
                    />
                  </AField>
                  <AField label="Interligne">
                    <AInput
                      type="number"
                      step="0.05"
                      value={String(current.lineHeight)}
                      onChange={(event) =>
                        patchElement(current.id, { lineHeight: Number(event.target.value) || 1 })
                      }
                    />
                  </AField>
                  <AField label="Rotation">
                    <select
                      className={softSelect}
                      value={String(current.rotationDeg)}
                      onChange={(event) =>
                        patchElement(current.id, {
                          rotationDeg: Number(event.target.value) as 0 | 90 | 180 | 270,
                        })
                      }
                    >
                      <option value="0">0°</option>
                      <option value="90">90°</option>
                      <option value="180">180°</option>
                      <option value="270">270°</option>
                    </select>
                  </AField>
                  <AField label="Alignement">
                    <select
                      className={softSelect}
                      value={current.align}
                      onChange={(event) =>
                        patchElement(current.id, {
                          align: event.target.value as print.LayoutElement["align"],
                        })
                      }
                    >
                      <option value="left">Gauche</option>
                      <option value="center">Centre</option>
                      <option value="right">Droite</option>
                    </select>
                  </AField>
                  <AField label="Police">
                    <select
                      className={softSelect}
                      value={current.font}
                      onChange={(event) =>
                        patchElement(current.id, {
                          font: event.target.value as "sans" | "serif",
                        })
                      }
                    >
                      <option value="sans">Sans serif</option>
                      <option value="serif">Serif</option>
                    </select>
                  </AField>
                </div>
                <div className="flex flex-wrap gap-3 text-[length:var(--a-text-xs)]">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={current.bold}
                      onChange={(event) => patchElement(current.id, { bold: event.target.checked })}
                    />
                    Gras
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={current.italic}
                      onChange={(event) => patchElement(current.id, { italic: event.target.checked })}
                    />
                    Italique
                  </label>
                </div>
              </div>
            </section>
          ) : null}

          <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
            <h3 className="text-[length:var(--a-text-sm)] font-medium">Calibration TSC</h3>
            <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Imprimez un test, comparez au cadre rouge, puis ajustez rotation, X/Y et échelle.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <AField label="Rotation">
                <select
                  className={softSelect}
                  value={calibration.rotationDeg}
                  onChange={(event) => {
                    setCalibration({ ...calibration, rotationDeg: event.target.value });
                    setDirty(true);
                  }}
                >
                  <option value="0">0°</option>
                  <option value="90">90°</option>
                  <option value="180">180°</option>
                  <option value="270">270°</option>
                </select>
              </AField>
              <AField label="Échelle %">
                <AInput
                  type="number"
                  min={50}
                  max={150}
                  value={calibration.scalePercent}
                  onChange={(event) => {
                    setCalibration({ ...calibration, scalePercent: event.target.value });
                    setDirty(true);
                  }}
                />
              </AField>
              <AField label="Décalage X (mm)">
                <AInput
                  type="number"
                  step="0.1"
                  min={-20}
                  max={20}
                  value={calibration.offsetXmm}
                  onChange={(event) => {
                    setCalibration({ ...calibration, offsetXmm: event.target.value });
                    setDirty(true);
                  }}
                />
              </AField>
              <AField label="Décalage Y (mm)">
                <AInput
                  type="number"
                  step="0.1"
                  min={-20}
                  max={20}
                  value={calibration.offsetYmm}
                  onChange={(event) => {
                    setCalibration({ ...calibration, offsetYmm: event.target.value });
                    setDirty(true);
                  }}
                />
              </AField>
            </div>
          </section>
        </aside>
      </div>

      <ADialog
        open={newOpen}
        onOpenChange={setNewOpen}
        title="Nouveau modèle d'étiquette"
        description="Dimensions du papier préimprimé, en millimètres."
        footer={
          <div className="flex justify-end gap-2">
            <AButton variant="secondary" onClick={() => setNewOpen(false)}>
              Annuler
            </AButton>
            <AButton
              onClick={() => void onCreateModel()}
              disabled={busy !== null || !newModel.code.trim() || !newModel.name.trim()}
            >
              {busy === "create" ? "Création…" : "Créer"}
            </AButton>
          </div>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <AField label="Code">
            <AInput
              value={newModel.code}
              placeholder="MOZZ-250"
              onChange={(event) => setNewModel({ ...newModel, code: event.target.value })}
            />
          </AField>
          <AField label="Nom">
            <AInput
              value={newModel.name}
              placeholder="Mozzarella 250 g — 75 × 105 mm"
              onChange={(event) => setNewModel({ ...newModel, name: event.target.value })}
            />
          </AField>
          <AField label="Largeur (mm)">
            <AInput
              type="number"
              value={newModel.widthMm}
              onChange={(event) => setNewModel({ ...newModel, widthMm: event.target.value })}
            />
          </AField>
          <AField label="Hauteur (mm)">
            <AInput
              type="number"
              value={newModel.heightMm}
              onChange={(event) => setNewModel({ ...newModel, heightMm: event.target.value })}
            />
          </AField>
        </div>
      </ADialog>
    </div>
  );
}
