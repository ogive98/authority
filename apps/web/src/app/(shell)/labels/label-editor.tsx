"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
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
import {
  fetchSalubritaCertificate,
  type SalubritaCertificateItem,
} from "@/lib/inventory";
import { fetchProducts, type Product } from "@/lib/products";
import * as print from "@/lib/print";

const KIND_LABELS: Record<print.LayoutElementKind, string> = {
  productionDate: "Date de production",
  dlc: "DLC",
  netWeight: "Poids net (GR)",
  lotCode: "N° de lot",
  text: "Texte libre",
  barcode: "Code-barres",
  image: "Image",
};

const KIND_SHORT: Record<print.LayoutElementKind, string> = {
  productionDate: "Date prod.",
  dlc: "DLC",
  netWeight: "Poids net",
  lotCode: "Lot",
  text: "Texte",
  barcode: "Code-barres",
  image: "Image",
};

const TEXT_KINDS: print.LayoutElementKind[] = [
  "productionDate",
  "dlc",
  "netWeight",
  "lotCode",
  "text",
];

type BwipLib = { toSVG: (opts: Record<string, unknown>) => string };

let bwipPromise: Promise<BwipLib | null> | null = null;
function loadBwip(): Promise<BwipLib | null> {
  bwipPromise ??= import("bwip-js/browser")
    .then((mod) => {
      const candidates = mod as unknown as { default?: BwipLib } & BwipLib;
      return candidates.default ?? candidates;
    })
    .catch(() => null);
  return bwipPromise;
}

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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function snapValue(value: number, step: number): number {
  return Math.round(value / step) * step;
}

function cloneLayout(layout: print.LabelLayout): print.LabelLayout {
  return {
    version: 1,
    elements: layout.elements.map((element) => ({ ...element })),
  };
}

const HANDLE_STYLE: CSSProperties = {
  position: "absolute",
  width: 9,
  height: 9,
  borderRadius: 2,
  background: "var(--a-accent, #2563eb)",
  border: "1px solid #fff",
  touchAction: "none",
};

let elementSeq = 0;
function newElement(
  kind: print.LayoutElementKind,
  widthMm: number,
  heightMm: number,
): print.LayoutElement {
  elementSeq += 1;
  const base: print.LayoutElement = {
    id: `el-${Date.now()}-${elementSeq}`,
    kind,
    text: "",
    suffix: null,
    suffixRtl: false,
    suffixGapMm: 1.2,
    widthMm: null,
    fontSizeMm: 3,
    bold: true,
    italic: false,
    align: "left",
    rotationDeg: 0,
    lineHeight: 1.2,
    font: "sans",
    underline: false,
    invert: false,
    letterSpacingMm: 0,
    locked: false,
    yMm: Math.round(heightMm / 2),
    xMm: Math.round(widthMm / 4),
  };
  switch (kind) {
    case "productionDate":
      return { ...base, text: "Date prod.:{{productionDate}}" };
    case "dlc":
      return { ...base, text: "DLC:{{dlc}}", yMm: base.yMm + 8 };
    case "netWeight":
      return {
        ...base,
        text: "Poids net",
        suffix: "GR {{netWeight}}",
        suffixGapMm: 3,
        fontSizeMm: 3.2,
      };
    case "lotCode":
      return { ...base, text: "Lot:{{lotCode}}" };
    case "barcode":
      return {
        ...base,
        text: "{{lotCode}}",
        widthMm: 30,
        barcodeFormat: "CODE128",
        barcodeHeightMm: 15,
        barcodeShowText: true,
        yMm: base.yMm + 16,
      };
    case "image":
      return {
        ...base,
        text: "",
        widthMm: 30,
        imageHeightMm: 20,
        imageFit: "contain",
        yMm: base.yMm + 24,
      };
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
  const [layout, setLayout] = useState<print.LabelLayout>({
    version: 1,
    elements: [],
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [history, setHistory] = useState<{
    past: print.LabelLayout[];
    future: print.LabelLayout[];
  }>({ past: [], future: [] });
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
  const [fitPxPerMm, setFitPxPerMm] = useState(4);
  const [zoom, setZoom] = useState(1);
  const [snap, setSnap] = useState(true);
  const [cursorMm, setCursorMm] = useState<{ x: number; y: number } | null>(null);
  const [bwip, setBwip] = useState<BwipLib | null>(null);
  const [gesture, setGesture] = useState<"none" | "drag" | "resize" | "lasso">(
    "none",
  );
  const [lassoBox, setLassoBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [bgVersion, setBgVersion] = useState(0);
  const [certificateItems, setCertificateItems] = useState<
    SalubritaCertificateItem[]
  >([]);
  const [assetBusy, setAssetBusy] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newModel, setNewModel] = useState({
    code: "",
    name: "",
    widthMm: "99",
    heightMm: "99",
  });

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const selectionRef = useRef(selectedIds);
  selectionRef.current = selectedIds;
  const historyRef = useRef(history);
  historyRef.current = history;
  const snapRef = useRef(snap);
  snapRef.current = snap;

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const elementRefs = useRef(new Map<string, HTMLDivElement>());
  const dragRef = useRef<{
    ids: string[];
    origins: Record<string, { x: number; y: number }>;
    startX: number;
    startY: number;
    snapshot: print.LabelLayout;
    moved: boolean;
  } | null>(null);
  const resizeRef = useRef<{
    id: string;
    mode: "width" | "height";
    startX: number;
    startY: number;
    startW: number;
    startH: number;
    startFont: number;
    snapshot: print.LabelLayout;
    moved: boolean;
  } | null>(null);
  const lassoRef = useRef<{
    startX: number;
    startY: number;
    rectLeft: number;
    rectTop: number;
    additive: boolean;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const assetInputRef = useRef<HTMLInputElement | null>(null);
  const assetTargetRef = useRef<string | null>(null);
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});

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
  const pxPerMm = Math.max(0.5, fitPxPerMm * zoom);

  const certificateLine = useMemo(
    () =>
      product
        ? (certificateItems.find((item) => item.productId === product.id) ??
          null)
        : null,
    [product, certificateItems],
  );

  const samples = useMemo(() => {
    const production = certificateLine?.productionDate ?? todayIso();
    const dlc = certificateLine?.dlc ?? todayIso(8);
    return {
      productionDate: frDate(production),
      packDate: frDate(certificateLine?.packDate ?? production),
      dlc: frDate(dlc),
      today: frDate(todayIso()),
      netWeight: String(product?.netWeightG ?? 200),
      lotCode: certificateLine?.lotCode ?? "LOT-DEMO",
      productName: product?.name ?? "Produit",
      productSku: product?.sku ?? "SKU",
    };
  }, [product, certificateLine]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedElements = useMemo(
    () => layout.elements.filter((element) => selectedSet.has(element.id)),
    [layout, selectedSet],
  );
  const single = selectedElements.length === 1 ? selectedElements[0] : null;

  const load = useCallback(async () => {
    setState("loading");
    const [templatesRes, productsRes, certificateRes] = await Promise.all([
      print.fetchPrintTemplates(),
      fetchProducts(),
      fetchSalubritaCertificate(),
    ]);
    if (!templatesRes.ok) {
      setState("error");
      setError(templatesRes.message);
      return;
    }
    setTemplates(templatesRes.data);
    if (productsRes.ok) setProducts(productsRes.data.items);
    if (certificateRes.ok) setCertificateItems(certificateRes.data.items);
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
            elements: next.layoutJson.elements.map((element) => ({
              ...element,
            })),
          }
        : { version: 1, elements: [] },
    );
    setCalibration({
      rotationDeg: String(next.rotationDeg),
      offsetXmm: String(next.offsetXmm),
      offsetYmm: String(next.offsetYmm),
      scalePercent: String(next.scalePercent),
    });
    setSelectedIds([]);
    setHistory({ past: [], future: [] });
    setDirty(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (template) applyTemplate(template);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    let alive = true;
    void loadBwip().then((lib) => {
      if (alive) setBwip(lib);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0) setFitPxPerMm(width / widthMm);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [widthMm, state]);

  const pushPast = useCallback((snapshot: print.LabelLayout) => {
    setHistory((current) => {
      const next = {
        past: [...current.past.slice(-79), snapshot],
        future: [],
      };
      historyRef.current = next;
      return next;
    });
  }, []);

  const applyLayout = useCallback(
    (next: print.LabelLayout, record: boolean) => {
      const previous = layoutRef.current;
      if (next === previous) return;
      layoutRef.current = next;
      setLayout(next);
      setDirty(true);
      if (record) pushPast(previous);
    },
    [pushPast],
  );

  const undo = useCallback(() => {
    const { past, future } = historyRef.current;
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    const nextHistory = {
      past: past.slice(0, -1),
      future: [layoutRef.current, ...future].slice(0, 80),
    };
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    layoutRef.current = previous;
    setLayout(previous);
    setDirty(true);
  }, []);

  const redo = useCallback(() => {
    const { past, future } = historyRef.current;
    if (future.length === 0) return;
    const next = future[0];
    const nextHistory = {
      past: [...past.slice(-79), layoutRef.current],
      future: future.slice(1),
    };
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    layoutRef.current = next;
    setLayout(next);
    setDirty(true);
  }, []);

  const patchElement = useCallback(
    (id: string, patch: Partial<print.LayoutElement>, record = true) => {
      applyLayout(
        {
          ...layoutRef.current,
          elements: layoutRef.current.elements.map((element) =>
            element.id === id ? { ...element, ...patch } : element,
          ),
        },
        record,
      );
    },
    [applyLayout],
  );

  const patchSelected = useCallback(
    (patch: Partial<print.LayoutElement>) => {
      const ids = new Set(selectionRef.current);
      if (ids.size === 0) return;
      applyLayout(
        {
          ...layoutRef.current,
          elements: layoutRef.current.elements.map((element) =>
            ids.has(element.id) ? { ...element, ...patch } : element,
          ),
        },
        true,
      );
    },
    [applyLayout],
  );

  function measureElement(id: string): { w: number; h: number } {
    const node = elementRefs.current.get(id);
    if (!node) {
      const element = layoutRef.current.elements.find((item) => item.id === id);
      return {
        w: element?.widthMm ?? 20,
        h: element?.fontSizeMm ?? 10,
      };
    }
    return {
      w: node.offsetWidth / pxPerMm,
      h: node.offsetHeight / pxPerMm,
    };
  }

  function deleteSelection() {
    const ids = new Set(selectionRef.current);
    if (ids.size === 0) return;
    applyLayout(
      {
        ...layoutRef.current,
        elements: layoutRef.current.elements.filter(
          (element) => !ids.has(element.id),
        ),
      },
      true,
    );
    setSelectedIds([]);
  }

  function duplicateSelection() {
    const source = layoutRef.current.elements.filter((element) =>
      selectionRef.current.includes(element.id),
    );
    if (source.length === 0) return;
    const clones = source.map((element) => {
      elementSeq += 1;
      return {
        ...element,
        id: `el-${Date.now()}-${elementSeq}`,
        xMm: round1(clamp(element.xMm + 2, 0, widthMm)),
        yMm: round1(clamp(element.yMm + 2, 0, heightMm)),
        locked: false,
      };
    });
    applyLayout(
      {
        ...layoutRef.current,
        elements: [...layoutRef.current.elements, ...clones],
      },
      true,
    );
    setSelectedIds(clones.map((clone) => clone.id));
  }

  function nudge(dx: number, dy: number) {
    const ids = new Set(selectionRef.current);
    if (ids.size === 0) return;
    applyLayout(
      {
        ...layoutRef.current,
        elements: layoutRef.current.elements.map((element) =>
          ids.has(element.id) && !element.locked
            ? {
                ...element,
                xMm: round1(clamp(element.xMm + dx, -20, widthMm + 20)),
                yMm: round1(clamp(element.yMm + dy, -20, heightMm + 20)),
              }
            : element,
        ),
      },
      true,
    );
  }

  function alignSelection(
    mode: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom",
  ) {
    const ids = new Set(selectionRef.current);
    if (ids.size === 0) return;
    applyLayout(
      {
        ...layoutRef.current,
        elements: layoutRef.current.elements.map((element) => {
          if (!ids.has(element.id) || element.locked) return element;
          const size = measureElement(element.id);
          switch (mode) {
            case "left":
              return { ...element, xMm: 0 };
            case "hcenter":
              return {
                ...element,
                xMm: round1((widthMm - size.w) / 2),
              };
            case "right":
              return { ...element, xMm: round1(widthMm - size.w) };
            case "top":
              return { ...element, yMm: 0 };
            case "vcenter":
              return {
                ...element,
                yMm: round1((heightMm - size.h) / 2),
              };
            case "bottom":
              return { ...element, yMm: round1(heightMm - size.h) };
          }
        }),
      },
      true,
    );
  }

  function distributeSelection(axis: "h" | "v") {
    const items = layoutRef.current.elements.filter(
      (element) => selectionRef.current.includes(element.id) && !element.locked,
    );
    if (items.length < 3) return;
    const sorted = [...items].sort((a, b) =>
      axis === "h" ? a.xMm - b.xMm : a.yMm - b.yMm,
    );
    const sizes = sorted.map((element) => {
      const size = measureElement(element.id);
      return axis === "h" ? size.w : size.h;
    });
    const start = axis === "h" ? sorted[0].xMm : sorted[0].yMm;
    const lastIndex = sorted.length - 1;
    const end =
      (axis === "h" ? sorted[lastIndex].xMm : sorted[lastIndex].yMm) +
      sizes[lastIndex];
    const total = sizes.reduce((sum, size) => sum + size, 0);
    const gap = (end - start - total) / lastIndex;
    const positions = new Map<string, number>();
    let cursor = start;
    sorted.forEach((element, index) => {
      positions.set(element.id, round1(cursor));
      cursor += sizes[index] + gap;
    });
    applyLayout(
      {
        ...layoutRef.current,
        elements: layoutRef.current.elements.map((element) => {
          const position = positions.get(element.id);
          if (position == null) return element;
          return axis === "h"
            ? { ...element, xMm: position }
            : { ...element, yMm: position };
        }),
      },
      true,
    );
  }

  function reorderSelection(
    mode: "front" | "back" | "forward" | "backward",
  ) {
    const ids = new Set(selectionRef.current);
    if (ids.size === 0) return;
    const isSelected = (element: print.LayoutElement) => ids.has(element.id);
    let elements = [...layoutRef.current.elements];
    if (mode === "front") {
      elements = [
        ...elements.filter((element) => !isSelected(element)),
        ...elements.filter(isSelected),
      ];
    } else if (mode === "back") {
      elements = [
        ...elements.filter(isSelected),
        ...elements.filter((element) => !isSelected(element)),
      ];
    } else if (mode === "forward") {
      for (let index = elements.length - 2; index >= 0; index -= 1) {
        if (isSelected(elements[index]) && !isSelected(elements[index + 1])) {
          [elements[index], elements[index + 1]] = [
            elements[index + 1],
            elements[index],
          ];
        }
      }
    } else {
      for (let index = 1; index < elements.length; index += 1) {
        if (isSelected(elements[index]) && !isSelected(elements[index - 1])) {
          [elements[index], elements[index - 1]] = [
            elements[index - 1],
            elements[index],
          ];
        }
      }
    }
    applyLayout({ ...layoutRef.current, elements }, true);
  }

  function onElementPointerDown(
    event: ReactPointerEvent<HTMLDivElement>,
    element: print.LayoutElement,
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const already = selectedSet.has(element.id);
    if (event.shiftKey) {
      setSelectedIds(
        already
          ? selectedIds.filter((id) => id !== element.id)
          : [...selectedIds, element.id],
      );
      return;
    }
    const ids = already ? selectedIds : [element.id];
    if (!already) setSelectedIds(ids);
    if (element.locked) return;
    const origins: Record<string, { x: number; y: number }> = {};
    for (const id of ids) {
      const item = layoutRef.current.elements.find((entry) => entry.id === id);
      if (item && !item.locked) origins[id] = { x: item.xMm, y: item.yMm };
    }
    if (Object.keys(origins).length === 0) return;
    dragRef.current = {
      ids,
      origins,
      startX: event.clientX,
      startY: event.clientY,
      snapshot: cloneLayout(layoutRef.current),
      moved: false,
    };
    setGesture("drag");
  }

  function onHandlePointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    element: print.LayoutElement,
    mode: "width" | "height",
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const size = measureElement(element.id);
    resizeRef.current = {
      id: element.id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      startW: element.widthMm ?? size.w,
      startH:
        element.kind === "barcode"
          ? element.barcodeHeightMm ?? 15
          : element.kind === "image"
            ? element.imageHeightMm ?? 20
            : element.fontSizeMm,
      startFont: element.fontSizeMm,
      snapshot: cloneLayout(layoutRef.current),
      moved: false,
    };
    setGesture("resize");
  }

  useEffect(() => {
    if (gesture === "none") return;
    const move = (event: PointerEvent) => {
      if (gesture === "drag") {
        const drag = dragRef.current;
        if (!drag) return;
        const dx = (event.clientX - drag.startX) / pxPerMm;
        const dy = (event.clientY - drag.startY) / pxPerMm;
        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) drag.moved = true;
        const step = snapRef.current ? 1 : 0.1;
        applyLayout(
          {
            ...layoutRef.current,
            elements: layoutRef.current.elements.map((element) => {
              const origin = drag.origins[element.id];
              if (!origin) return element;
              return {
                ...element,
                xMm: round1(
                  clamp(snapValue(origin.x + dx, step), 0, widthMm),
                ),
                yMm: round1(
                  clamp(snapValue(origin.y + dy, step), 0, heightMm),
                ),
              };
            }),
          },
          false,
        );
        return;
      }
      if (gesture === "resize") {
        const resize = resizeRef.current;
        if (!resize) return;
        const dx = (event.clientX - resize.startX) / pxPerMm;
        const dy = (event.clientY - resize.startY) / pxPerMm;
        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) resize.moved = true;
        const element = layoutRef.current.elements.find(
          (item) => item.id === resize.id,
        );
        if (!element) return;
        let patch: Partial<print.LayoutElement>;
        if (resize.mode === "width") {
          patch = { widthMm: round1(clamp(resize.startW + dx, 1, 300)) };
        } else if (element.kind === "barcode") {
          patch = {
            barcodeHeightMm: round1(clamp(resize.startH + dy, 5, 80)),
          };
        } else if (element.kind === "image") {
          patch = {
            imageHeightMm: round1(clamp(resize.startH + dy, 2, 300)),
          };
        } else {
          patch = { fontSizeMm: round1(clamp(resize.startFont + dy, 1, 30)) };
        }
        applyLayout(
          {
            ...layoutRef.current,
            elements: layoutRef.current.elements.map((item) =>
              item.id === element.id ? { ...item, ...patch } : item,
            ),
          },
          false,
        );
        return;
      }
      if (gesture === "lasso") {
        const lasso = lassoRef.current;
        if (!lasso) return;
        const left = Math.min(lasso.startX, event.clientX) - lasso.rectLeft;
        const top = Math.min(lasso.startY, event.clientY) - lasso.rectTop;
        setLassoBox({
          x: left,
          y: top,
          w: Math.abs(event.clientX - lasso.startX),
          h: Math.abs(event.clientY - lasso.startY),
        });
      }
    };
    const up = (event: PointerEvent) => {
      if (gesture === "drag") {
        const drag = dragRef.current;
        if (drag?.moved) pushPast(drag.snapshot);
        dragRef.current = null;
      } else if (gesture === "resize") {
        const resize = resizeRef.current;
        if (resize?.moved) pushPast(resize.snapshot);
        resizeRef.current = null;
      } else if (gesture === "lasso") {
        const lasso = lassoRef.current;
        const left = Math.min(lasso?.startX ?? 0, event.clientX) - (lasso?.rectLeft ?? 0);
        const top = Math.min(lasso?.startY ?? 0, event.clientY) - (lasso?.rectTop ?? 0);
        const right = Math.max(lasso?.startX ?? 0, event.clientX) - (lasso?.rectLeft ?? 0);
        const bottom = Math.max(lasso?.startY ?? 0, event.clientY) - (lasso?.rectTop ?? 0);
        const hits: string[] = [];
        elementRefs.current.forEach((node, id) => {
          const rect = node.getBoundingClientRect();
          const nodeLeft = rect.left - (lasso?.rectLeft ?? 0);
          const nodeTop = rect.top - (lasso?.rectTop ?? 0);
          if (
            nodeLeft < right &&
            nodeLeft + rect.width > left &&
            nodeTop < bottom &&
            nodeTop + rect.height > top
          ) {
            hits.push(id);
          }
        });
        if (hits.length > 0) {
          setSelectedIds((current) =>
            lasso?.additive
              ? [...new Set([...current, ...hits])]
              : hits,
          );
        } else if (!lasso?.additive) {
          setSelectedIds([]);
        }
        lassoRef.current = null;
        setLassoBox(null);
      }
      setGesture("none");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [gesture, pxPerMm, widthMm, heightMm, applyLayout, pushPast]);

  useEffect(() => {
    keyHandlerRef.current = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (mod && key === "a") {
        event.preventDefault();
        setSelectedIds(layoutRef.current.elements.map((element) => element.id));
        return;
      }
      if (mod && key === "d") {
        event.preventDefault();
        duplicateSelection();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (selectionRef.current.length > 0) {
          event.preventDefault();
          deleteSelection();
        }
        return;
      }
      if (event.key === "Escape") {
        setSelectedIds([]);
        return;
      }
      if (event.key.startsWith("Arrow")) {
        if (selectionRef.current.length === 0) return;
        event.preventDefault();
        const step = event.shiftKey ? 1 : 0.1;
        const dx =
          event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy =
          event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        nudge(dx, dy);
      }
    };
  });

  useEffect(() => {
    const handler = (event: KeyboardEvent) => keyHandlerRef.current(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  function addElement(kind: print.LayoutElementKind) {
    const element = newElement(kind, widthMm, heightMm);
    applyLayout(
      { ...layoutRef.current, elements: [...layoutRef.current.elements, element] },
      true,
    );
    setSelectedIds([element.id]);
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

  async function onUploadAsset(file: File | null, elementId: string) {
    if (!template || !file) return;
    setAssetBusy(elementId);
    setError(null);
    const res = await print.uploadTemplateAsset(template.id, file);
    setAssetBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    patchElement(elementId, { assetId: res.data.id });
    setNotice("Image ajoutée au modèle.");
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
    setNotice(
      "Modèle créé — chargez l'étiquette préimprimée puis placez les champs.",
    );
  }

  function barcodeSrc(element: print.LayoutElement): string | null {
    if (!bwip) return null;
    const value = fillSample(element.text, samples).trim();
    if (!value) return null;
    try {
      const svg = bwip.toSVG({
        bcid:
          element.barcodeFormat === "QR"
            ? "qrcode"
            : element.barcodeFormat === "EAN13"
              ? "ean13"
              : "code128",
        text: value,
        scale: 3,
        height: element.barcodeHeightMm ?? 15,
        includetext:
          element.barcodeFormat !== "QR" && element.barcodeShowText !== false,
        textxalign: "center",
      });
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    } catch {
      return null;
    }
  }

  if (state === "loading") return <ASkeleton />;
  if (state === "error") {
    return (
      <AEmptyState
        title="Éditeur indisponible"
        description={error ?? "Erreur de chargement."}
      />
    );
  }
  if (templates.length === 0) {
    return (
      <AEmptyState
        title="Aucun modèle"
        description="Créez un modèle pour ouvrir l'éditeur visuel."
      />
    );
  }

  const backgroundSrc =
    template?.hasBackground && template
      ? print.templateBackgroundUrl(
          template.id,
          `${template.updatedAt}-${bgVersion}`,
        )
      : null;

  function renderElement(element: print.LayoutElement) {
    const isSelected = selectedSet.has(element.id);
    const rotation = element.rotationDeg ?? 0;
    const base: CSSProperties = {
      position: "absolute",
      left: element.xMm * pxPerMm,
      top: element.yMm * pxPerMm,
      transform: rotation ? `rotate(${rotation}deg)` : undefined,
      transformOrigin: "0 0",
      outline: isSelected
        ? "1.5px solid var(--a-accent, #2563eb)"
        : "1px dashed rgba(0,0,0,.18)",
      outlineOffset: 2,
      cursor: element.locked ? "default" : "move",
      userSelect: "none",
      touchAction: "none",
    };

    let content: ReactNode = null;
    if (element.kind === "image") {
      const src =
        template && element.assetId
          ? print.templateAssetUrl(template.id, element.assetId)
          : null;
      content = src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          draggable={false}
          style={{
            display: "block",
            width: element.widthMm ? element.widthMm * pxPerMm : "auto",
            height: (element.imageHeightMm ?? 20) * pxPerMm,
            objectFit: element.imageFit === "fill" ? "fill" : "contain",
          }}
        />
      ) : (
        <div
          style={{
            width: (element.widthMm ?? 30) * pxPerMm,
            height: (element.imageHeightMm ?? 20) * pxPerMm,
            border: "1px dashed rgba(0,0,0,.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 11,
            color: "#555",
          }}
        >
          Image à charger
        </div>
      );
    } else if (element.kind === "barcode") {
      const src = barcodeSrc(element);
      content = src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          draggable={false}
          style={{
            display: "block",
            width: element.widthMm ? element.widthMm * pxPerMm : "auto",
            height: element.widthMm
              ? "auto"
              : (element.barcodeHeightMm ?? 15) * pxPerMm,
            imageRendering: "pixelated",
          }}
        />
      ) : (
        <div
          style={{
            width: (element.widthMm ?? 30) * pxPerMm,
            height: (element.barcodeHeightMm ?? 15) * pxPerMm,
            border: "1px dashed rgba(0,0,0,.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 11,
            color: "#555",
          }}
        >
          {bwip ? "Code-barres invalide" : "Aperçu du code-barres…"}
        </div>
      );
    } else {
      content = (
        <div
          style={{
            width: element.widthMm ? element.widthMm * pxPerMm : undefined,
            fontSize: element.fontSizeMm * pxPerMm,
            lineHeight: element.lineHeight,
            fontWeight: element.bold ? 700 : 400,
            fontStyle: element.italic ? "italic" : "normal",
            textDecoration: element.underline ? "underline" : undefined,
            letterSpacing: element.letterSpacingMm
              ? `${element.letterSpacingMm * pxPerMm}px`
              : undefined,
            textAlign: element.align,
            fontFamily:
              element.font === "serif"
                ? "Georgia, 'Times New Roman', serif"
                : "Tahoma, Arial, sans-serif",
            whiteSpace: element.widthMm ? "normal" : "nowrap",
            color: element.invert ? "#fff" : "#111",
            background: element.invert ? "#000" : "transparent",
            padding: element.invert ? `${0.4 * pxPerMm}px` : undefined,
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
    }

    return (
      <div
        key={element.id}
        ref={(node) => {
          if (node) elementRefs.current.set(element.id, node);
          else elementRefs.current.delete(element.id);
        }}
        role="button"
        tabIndex={0}
        aria-label={`Champ ${KIND_SHORT[element.kind]}`}
        style={base}
        onPointerDown={(event) => onElementPointerDown(event, element)}
      >
        {content}
        {isSelected && !element.locked ? (
          <>
            <button
              type="button"
              aria-label="Redimensionner la largeur"
              style={{ ...HANDLE_STYLE, right: -5, top: "50%", marginTop: -5, cursor: "ew-resize" }}
              onPointerDown={(event) => onHandlePointerDown(event, element, "width")}
            />
            <button
              type="button"
              aria-label="Redimensionner la hauteur"
              style={{ ...HANDLE_STYLE, bottom: -5, left: "50%", marginLeft: -5, cursor: "ns-resize" }}
              onPointerDown={(event) => onHandlePointerDown(event, element, "height")}
            />
          </>
        ) : null}
      </div>
    );
  }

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
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {dirty ? (
              <ABadge tone="warning">Modifications non enregistrées</ABadge>
            ) : null}
            <AButton variant="secondary" onClick={undo} disabled={history.past.length === 0}>
              Annuler
            </AButton>
            <AButton variant="secondary" onClick={redo} disabled={history.future.length === 0}>
              Rétablir
            </AButton>
            <AButton
              variant="secondary"
              onClick={() => template && applyTemplate(template)}
              disabled={!dirty}
            >
              Réinitialiser
            </AButton>
            <AButton onClick={() => void save()} disabled={busy !== null}>
              {busy === "save" ? "Enregistrement…" : "Enregistrer"}
            </AButton>
            <AButton
              variant="secondary"
              onClick={() => void onTestPrint()}
              disabled={busy !== null}
            >
              {busy === "test" ? "Envoi…" : "Imprimer un test"}
            </AButton>
          </div>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[14rem_minmax(0,1fr)_21rem]">
        <aside className="space-y-4">
          <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
            <h3 className="text-[length:var(--a-text-sm)] font-medium">Champs</h3>
            <div className="mt-2 flex flex-col gap-2">
              {(Object.keys(KIND_LABELS) as print.LayoutElementKind[]).map(
                (kind) => (
                  <AButton
                    key={kind}
                    variant="secondary"
                    onClick={() => addElement(kind)}
                  >
                    + {KIND_LABELS[kind]}
                  </AButton>
                ),
              )}
            </div>
          </section>

          <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
            <h3 className="text-[length:var(--a-text-sm)] font-medium">
              Calques{" "}
              <span className="text-[length:var(--a-text-xs)] font-normal text-a-fg-subtle">
                ({layout.elements.length})
              </span>
            </h3>
            <ul className="mt-2 space-y-1">
              {layout.elements.length === 0 ? (
                <li className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  Aucun champ — ajoutez la date, la DLC, un code-barres ou une image.
                </li>
              ) : null}
              {[...layout.elements].reverse().map((element) => (
                <li key={element.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    className={`min-w-0 flex-1 truncate rounded-[var(--a-radius-sm)] px-2 py-1 text-left text-[length:var(--a-text-xs)] ${
                      selectedSet.has(element.id)
                        ? "bg-a-surface-3 font-medium"
                        : "hover:bg-a-surface-2"
                    }`}
                    onClick={(event) => {
                      if (event.shiftKey) {
                        setSelectedIds((current) =>
                          current.includes(element.id)
                            ? current.filter((id) => id !== element.id)
                            : [...current, element.id],
                        );
                      } else {
                        setSelectedIds([element.id]);
                      }
                    }}
                  >
                    {KIND_SHORT[element.kind]} · {element.xMm}/{element.yMm} mm
                  </button>
                  <button
                    type="button"
                    aria-label={element.locked ? "Déverrouiller" : "Verrouiller"}
                    className="rounded-[var(--a-radius-sm)] px-1 text-[length:var(--a-text-xs)] text-a-fg-subtle hover:bg-a-surface-2"
                    onClick={() => patchElement(element.id, { locked: !element.locked })}
                  >
                    {element.locked ? "Verrouillé" : "Libre"}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>

        <section className="min-w-0 rounded-[var(--a-radius-md)] border border-a-stroke p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[length:var(--a-text-sm)] font-medium">
                Aperçu au millimètre
              </h3>
              <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                {widthMm} × {heightMm} mm ·{" "}
                {selectedIds.length > 1
                  ? `${selectedIds.length} champs sélectionnés`
                  : "glissez les champs sur le fond de repère"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                {cursorMm ? `X ${cursorMm.x} · Y ${cursorMm.y} mm` : "—"}
              </span>
              <label className="flex items-center gap-1 text-[length:var(--a-text-xs)]">
                <input
                  type="checkbox"
                  checked={snap}
                  onChange={(event) => setSnap(event.target.checked)}
                />
                Aimant 1 mm
              </label>
              <AButton
                variant="ghost"
                onClick={() => setZoom((value) => Math.max(0.5, round1(value - 0.15)))}
              >
                −
              </AButton>
              <span className="w-12 text-center text-[length:var(--a-text-xs)]">
                {Math.round(zoom * 100)} %
              </span>
              <AButton
                variant="ghost"
                onClick={() => setZoom((value) => Math.min(3, round1(value + 0.15)))}
              >
                +
              </AButton>
              <AButton variant="ghost" onClick={() => setZoom(1)}>
                Ajuster
              </AButton>
            </div>
          </div>

          <div className="overflow-auto">
            <div
              ref={canvasRef}
              className="mx-auto w-full"
              style={{ maxWidth: `${widthMm * pxPerMm}px` }}
            >
              <div
                className="relative overflow-hidden rounded-[var(--a-radius-sm)] border border-a-stroke bg-white shadow-sm"
                style={{
                  width: widthMm * pxPerMm,
                  height: heightMm * pxPerMm,
                  backgroundImage:
                    "linear-gradient(to right, rgba(0,0,0,.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,.04) 1px, transparent 1px), linear-gradient(to right, rgba(0,0,0,.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,.09) 1px, transparent 1px)",
                  backgroundSize: `${pxPerMm}px ${pxPerMm}px, ${pxPerMm}px ${pxPerMm}px, ${10 * pxPerMm}px ${10 * pxPerMm}px, ${10 * pxPerMm}px ${10 * pxPerMm}px`,
                  touchAction: "none",
                }}
                onPointerDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (!event.shiftKey) setSelectedIds([]);
                  const rect = event.currentTarget.getBoundingClientRect();
                  lassoRef.current = {
                    startX: event.clientX,
                    startY: event.clientY,
                    rectLeft: rect.left,
                    rectTop: rect.top,
                    additive: event.shiftKey,
                  };
                  setGesture("lasso");
                }}
                onPointerMove={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setCursorMm({
                    x: round1((event.clientX - rect.left) / pxPerMm),
                    y: round1((event.clientY - rect.top) / pxPerMm),
                  });
                }}
                onPointerLeave={() => setCursorMm(null)}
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
                {layout.elements.map(renderElement)}
                {lassoBox ? (
                  <div
                    className="pointer-events-none absolute border border-[var(--a-accent)]"
                    style={{
                      left: lassoBox.x,
                      top: lassoBox.y,
                      width: lassoBox.w,
                      height: lassoBox.h,
                      backgroundColor: "rgba(37, 99, 235, 0.12)",
                    }}
                  />
                ) : null}
              </div>
            </div>
          </div>
          <p className="mt-2 text-center text-[length:var(--a-text-xs)] text-a-fg-subtle">
            Maj = multi-sélection · flèches = 0,1 mm (Maj 1 mm) · Ctrl+Z annuler ·
            Ctrl+D dupliquer · le fond de repère ne sort jamais sur le papier
          </p>
        </section>

        <aside className="space-y-4">
          {single ? (
            <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[length:var(--a-text-sm)] font-medium">
                  Réglages · {KIND_SHORT[single.kind]}
                </h3>
                <ABadge tone={single.locked ? "warning" : "neutral"}>
                  {single.locked ? "Verrouillé" : "Libre"}
                </ABadge>
              </div>

              {single.kind === "barcode" ? (
                <div className="mt-2 space-y-3">
                  <AField label="Contenu (ex. {{lotCode}})">
                    <AInput
                      value={single.text}
                      onChange={(event) =>
                        patchElement(single.id, { text: event.target.value })
                      }
                    />
                  </AField>
                  <div className="grid grid-cols-2 gap-2">
                    <AField label="Symbologie">
                      <select
                        className={softSelect}
                        value={single.barcodeFormat ?? "CODE128"}
                        onChange={(event) =>
                          patchElement(single.id, {
                            barcodeFormat: event.target
                              .value as print.LayoutBarcodeFormat,
                          })
                        }
                      >
                        <option value="CODE128">Code 128</option>
                        <option value="EAN13">EAN-13</option>
                        <option value="QR">QR Code</option>
                      </select>
                    </AField>
                    <AField label="Hauteur (mm)">
                      <AInput
                        type="number"
                        step="0.5"
                        min={5}
                        max={80}
                        value={String(single.barcodeHeightMm ?? 15)}
                        onChange={(event) =>
                          patchElement(single.id, {
                            barcodeHeightMm: Number(event.target.value) || 15,
                          })
                        }
                      />
                    </AField>
                  </div>
                  <label className="flex items-center gap-1 text-[length:var(--a-text-xs)]">
                    <input
                      type="checkbox"
                      checked={single.barcodeShowText !== false}
                      onChange={(event) =>
                        patchElement(single.id, {
                          barcodeShowText: event.target.checked,
                        })
                      }
                    />
                    Afficher le texte sous le code
                  </label>
                </div>
              ) : null}

              {single.kind === "image" ? (
                <div className="mt-2 space-y-3">
                  <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                    PNG, JPEG ou WebP — l&apos;image est intégrée au modèle et
                    imprimée.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <AButton
                      variant="secondary"
                      disabled={assetBusy !== null}
                      onClick={() => {
                        assetTargetRef.current = single.id;
                        assetInputRef.current?.click();
                      }}
                    >
                      {assetBusy === single.id
                        ? "Chargement…"
                        : single.assetId
                          ? "Remplacer l'image"
                          : "Charger l'image"}
                    </AButton>
                    {single.assetId ? (
                      <AButton
                        variant="ghost"
                        onClick={() => patchElement(single.id, { assetId: null })}
                      >
                        Retirer
                      </AButton>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <AField label="Hauteur (mm)">
                      <AInput
                        type="number"
                        step="0.5"
                        min={2}
                        max={300}
                        value={String(single.imageHeightMm ?? 20)}
                        onChange={(event) =>
                          patchElement(single.id, {
                            imageHeightMm: Number(event.target.value) || 20,
                          })
                        }
                      />
                    </AField>
                    <AField label="Cadrage">
                      <select
                        className={softSelect}
                        value={single.imageFit ?? "contain"}
                        onChange={(event) =>
                          patchElement(single.id, {
                            imageFit: event.target
                              .value as print.LayoutImageFit,
                          })
                        }
                      >
                        <option value="contain">Conserver les proportions</option>
                        <option value="fill">Étirer</option>
                      </select>
                    </AField>
                  </div>
                </div>
              ) : null}

              {TEXT_KINDS.includes(single.kind) ? (
                <div className="mt-2 space-y-3">
                  <AField label="Texte ({{productionDate}}, {{dlc}}, {{netWeight}}, {{lotCode}})">
                    <AInput
                      value={single.text}
                      onChange={(event) =>
                        patchElement(single.id, { text: event.target.value })
                      }
                    />
                  </AField>
                  <AField label="Suffixe (facultatif)">
                    <AInput
                      value={single.suffix ?? ""}
                      onChange={(event) =>
                        patchElement(single.id, {
                          suffix: event.target.value || null,
                        })
                      }
                    />
                  </AField>
                  <label className="flex items-center gap-2 text-[length:var(--a-text-xs)]">
                    <input
                      type="checkbox"
                      checked={single.suffixRtl}
                      onChange={(event) =>
                        patchElement(single.id, { suffixRtl: event.target.checked })
                      }
                    />
                    Suffixe de droite à gauche (arabe)
                  </label>
                </div>
              ) : null}

              <div className="mt-3 grid grid-cols-2 gap-2">
                <AField label="X (mm)">
                  <AInput
                    type="number"
                    step="0.1"
                    value={String(single.xMm)}
                    onChange={(event) =>
                      patchElement(single.id, { xMm: Number(event.target.value) || 0 })
                    }
                  />
                </AField>
                <AField label="Y (mm)">
                  <AInput
                    type="number"
                    step="0.1"
                    value={String(single.yMm)}
                    onChange={(event) =>
                      patchElement(single.id, { yMm: Number(event.target.value) || 0 })
                    }
                  />
                </AField>
                <AField label="Largeur (mm)">
                  <AInput
                    type="number"
                    step="0.1"
                    value={single.widthMm == null ? "" : String(single.widthMm)}
                    placeholder="auto"
                    onChange={(event) =>
                      patchElement(single.id, {
                        widthMm: event.target.value
                          ? Number(event.target.value)
                          : null,
                      })
                    }
                  />
                </AField>
                <AField label="Rotation (°)">
                  <AInput
                    type="number"
                    step="1"
                    min={0}
                    max={359}
                    value={String(single.rotationDeg ?? 0)}
                    onChange={(event) =>
                      patchElement(single.id, {
                        rotationDeg: clamp(Number(event.target.value) || 0, 0, 359),
                      })
                    }
                  />
                </AField>
              </div>

              {TEXT_KINDS.includes(single.kind) ? (
                <>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <AField label="Taille (mm)">
                      <AInput
                        type="number"
                        step="0.1"
                        value={String(single.fontSizeMm)}
                        onChange={(event) =>
                          patchElement(single.id, {
                            fontSizeMm: Number(event.target.value) || 1,
                          })
                        }
                      />
                    </AField>
                    <AField label="Interligne">
                      <AInput
                        type="number"
                        step="0.05"
                        value={String(single.lineHeight)}
                        onChange={(event) =>
                          patchElement(single.id, {
                            lineHeight: Number(event.target.value) || 1,
                          })
                        }
                      />
                    </AField>
                    <AField label="Interlettre (mm)">
                      <AInput
                        type="number"
                        step="0.1"
                        min={0}
                        max={3}
                        value={String(single.letterSpacingMm ?? 0)}
                        onChange={(event) =>
                          patchElement(single.id, {
                            letterSpacingMm: Number(event.target.value) || 0,
                          })
                        }
                      />
                    </AField>
                    <AField label="Alignement">
                      <select
                        className={softSelect}
                        value={single.align}
                        onChange={(event) =>
                          patchElement(single.id, {
                            align: event.target
                              .value as print.LayoutElement["align"],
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
                        value={single.font}
                        onChange={(event) =>
                          patchElement(single.id, {
                            font: event.target.value as "sans" | "serif",
                          })
                        }
                      >
                        <option value="sans">Sans serif</option>
                        <option value="serif">Serif</option>
                      </select>
                    </AField>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-3 text-[length:var(--a-text-xs)]">
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={single.bold}
                        onChange={(event) =>
                          patchElement(single.id, { bold: event.target.checked })
                        }
                      />
                      Gras
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={single.italic}
                        onChange={(event) =>
                          patchElement(single.id, { italic: event.target.checked })
                        }
                      />
                      Italique
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={single.underline === true}
                        onChange={(event) =>
                          patchElement(single.id, {
                            underline: event.target.checked,
                          })
                        }
                      />
                      Souligné
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={single.invert === true}
                        onChange={(event) =>
                          patchElement(single.id, {
                            invert: event.target.checked,
                          })
                        }
                      />
                      Inversé
                    </label>
                  </div>
                </>
              ) : null}

              <div className="mt-3 flex flex-wrap gap-2">
                <AButton
                  variant="secondary"
                  onClick={() => patchElement(single.id, { locked: !single.locked })}
                >
                  {single.locked ? "Déverrouiller" : "Verrouiller"}
                </AButton>
                <AButton variant="secondary" onClick={duplicateSelection}>
                  Dupliquer
                </AButton>
                <AButton variant="ghost" onClick={deleteSelection}>
                  Supprimer
                </AButton>
              </div>
            </section>
          ) : selectedElements.length > 1 ? (
            <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
              <h3 className="text-[length:var(--a-text-sm)] font-medium">
                {selectedElements.length} champs sélectionnés
              </h3>
              <div className="mt-2 space-y-3">
                <div className="grid grid-cols-3 gap-1">
                  <AButton variant="secondary" onClick={() => alignSelection("left")}>
                    Gauche
                  </AButton>
                  <AButton variant="secondary" onClick={() => alignSelection("hcenter")}>
                    Centre H
                  </AButton>
                  <AButton variant="secondary" onClick={() => alignSelection("right")}>
                    Droite
                  </AButton>
                  <AButton variant="secondary" onClick={() => alignSelection("top")}>
                    Haut
                  </AButton>
                  <AButton variant="secondary" onClick={() => alignSelection("vcenter")}>
                    Centre V
                  </AButton>
                  <AButton variant="secondary" onClick={() => alignSelection("bottom")}>
                    Bas
                  </AButton>
                </div>
                <div className="flex flex-wrap gap-2">
                  <AButton
                    variant="secondary"
                    disabled={selectedElements.length < 3}
                    onClick={() => distributeSelection("h")}
                  >
                    Répartir H
                  </AButton>
                  <AButton
                    variant="secondary"
                    disabled={selectedElements.length < 3}
                    onClick={() => distributeSelection("v")}
                  >
                    Répartir V
                  </AButton>
                </div>
                <div className="flex flex-wrap gap-2">
                  <AButton variant="secondary" onClick={duplicateSelection}>
                    Dupliquer
                  </AButton>
                  <AButton variant="secondary" onClick={() => patchSelected({ locked: true })}>
                    Verrouiller
                  </AButton>
                  <AButton variant="secondary" onClick={() => patchSelected({ locked: false })}>
                    Déverrouiller
                  </AButton>
                  <AButton variant="ghost" onClick={deleteSelection}>
                    Supprimer
                  </AButton>
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
              <h3 className="text-[length:var(--a-text-sm)] font-medium">Sélection</h3>
              <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
                Cliquez un champ pour le régler, ou tracez un cadre sur l&apos;aperçu
                pour en sélectionner plusieurs.
              </p>
            </section>
          )}

          <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
            <h3 className="text-[length:var(--a-text-sm)] font-medium">Ordre</h3>
            <div className="mt-2 grid grid-cols-2 gap-1">
              <AButton
                variant="secondary"
                disabled={selectedIds.length === 0}
                onClick={() => reorderSelection("front")}
              >
                Premier plan
              </AButton>
              <AButton
                variant="secondary"
                disabled={selectedIds.length === 0}
                onClick={() => reorderSelection("forward")}
              >
                Avancer
              </AButton>
              <AButton
                variant="secondary"
                disabled={selectedIds.length === 0}
                onClick={() => reorderSelection("backward")}
              >
                Reculer
              </AButton>
              <AButton
                variant="secondary"
                disabled={selectedIds.length === 0}
                onClick={() => reorderSelection("back")}
              >
                Arrière-plan
              </AButton>
            </div>
          </section>

          <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
            <h3 className="text-[length:var(--a-text-sm)] font-medium">
              Étiquette préimprimée
            </h3>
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
                <AButton
                  variant="ghost"
                  onClick={() => void onClearBackground()}
                  disabled={busy !== null}
                >
                  Retirer
                </AButton>
              ) : null}
            </div>
          </section>

          <section className="rounded-[var(--a-radius-md)] border border-a-stroke p-4">
            <h3 className="text-[length:var(--a-text-sm)] font-medium">
              Calibration TSC
            </h3>
            <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-subtle">
              Imprimez un test, comparez au cadre rouge, puis ajustez rotation, X/Y et
              échelle.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <AField label="Rotation">
                <select
                  className={softSelect}
                  value={calibration.rotationDeg}
                  onChange={(event) => {
                    setCalibration({
                      ...calibration,
                      rotationDeg: event.target.value,
                    });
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
                    setCalibration({
                      ...calibration,
                      scalePercent: event.target.value,
                    });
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
                    setCalibration({
                      ...calibration,
                      offsetXmm: event.target.value,
                    });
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
                    setCalibration({
                      ...calibration,
                      offsetYmm: event.target.value,
                    });
                    setDirty(true);
                  }}
                />
              </AField>
            </div>
          </section>
        </aside>
      </div>

      <input
        ref={assetInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => {
          const target = assetTargetRef.current;
          assetTargetRef.current = null;
          const file = event.target.files?.[0] ?? null;
          if (target && file) void onUploadAsset(file, target);
          event.target.value = "";
        }}
      />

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
              disabled={
                busy !== null || !newModel.code.trim() || !newModel.name.trim()
              }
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
              onChange={(event) =>
                setNewModel({ ...newModel, code: event.target.value })
              }
            />
          </AField>
          <AField label="Nom">
            <AInput
              value={newModel.name}
              placeholder="Mozzarella 250 g — 75 × 105 mm"
              onChange={(event) =>
                setNewModel({ ...newModel, name: event.target.value })
              }
            />
          </AField>
          <AField label="Largeur (mm)">
            <AInput
              type="number"
              value={newModel.widthMm}
              onChange={(event) =>
                setNewModel({ ...newModel, widthMm: event.target.value })
              }
            />
          </AField>
          <AField label="Hauteur (mm)">
            <AInput
              type="number"
              value={newModel.heightMm}
              onChange={(event) =>
                setNewModel({ ...newModel, heightMm: event.target.value })
              }
            />
          </AField>
        </div>
      </ADialog>
    </div>
  );
}
