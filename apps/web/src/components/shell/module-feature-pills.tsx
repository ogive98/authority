"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { LucideIcon } from "lucide-react";
import { useUiT } from "@/lib/i18n/route-labels";
import {
  BanknoteArrowDown,
  BanknoteArrowUp,
  BarChart3,
  BadgeCheck,
  BookMarked,
  BookOpen,
  Boxes,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarRange,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CreditCard,
  Database,
  Factory,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  HardHat,
  HandCoins,
  Home,
  Inbox,
  Landmark,
  Layers,
  LayoutGrid,
  Library,
  ListTree,
  LockKeyhole,
  MapPin,
  MessageSquare,
  Notebook,
  Package,
  PackageSearch,
  PencilLine,
  Puzzle,
  ReceiptText,
  RotateCcw,
  Route,
  Scale,
  ScrollText,
  Send,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Stethoscope,
  Tag,
  Tags,
  Thermometer,
  Truck,
  Users,
  Wallet,
  Warehouse,
  Wrench,
} from "lucide-react";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { iconForFeature } from "./module-icons";
import { cn } from "@/lib/utils";

/** Explicit identity per known feature id — one glyph, no repetition per module. */
const FEATURE_ICONS: Record<string, LucideIcon> = {
  dashboard: Home,
  orders: ClipboardList,
  "sales-form": PencilLine,
  quotes: FileCheck2,
  returns: RotateCcw,
  "wa-inbox": MessageSquare,
  "fleet-vehicles": Truck,
  "fleet-planning": CalendarDays,
  "fleet-fuel-cards": CreditCard,
  shipments: Route,
  crates: Package,
  "open-items": Wallet,
  invoices: FileText,
  "credit-notes": ReceiptText,
  payments: BanknoteArrowDown,
  "payment-declarations": Inbox,
  instruments: CreditCard,
  promises: HandCoins,
  banking: Landmark,
  "ap-bills": ScrollText,
  "hr-employees": Users,
  "hr-job-titles": Briefcase,
  "hr-bulletins": FileSpreadsheet,
  "hr-conges": CalendarDays,
  "hr-advances": BanknoteArrowUp,
  "hr-ppe": HardHat,
  "tax-catalog": Landmark,
  "tax-tej-center": FileCheck2,
  "tax-expertise": Scale,
  gl: BookOpen,
  coa: Library,
  entries: BookMarked,
  journals: Notebook,
  "trial-balance": Scale,
  periods: CalendarRange,
  mapping: GitBranch,
  of: Factory,
  worksheet: ClipboardCheck,
  stock: Boxes,
  lots: Tags,
  salubrita: ShieldCheck,
  catalogue: LayoutGrid,
  customers: Users,
  suppliers: Truck,
  procurement: ShoppingCart,
  collect: BanknoteArrowDown,
  home: Home,
  disburse: BanknoteArrowUp,
  close: LockKeyhole,
  variances: Scale,
  library: FolderOpen,
  "repair-home": Wrench,
  "repair-diagnostics": Stethoscope,
  "backup-home": Database,
  "analytics-home": BarChart3,
  quality: BadgeCheck,
  haccp: Thermometer,
  traceability: Route,
  automation: Sparkles,
  attendance: Clock,
  payroll: FileSpreadsheet,
  portals: Globe,
  prefs: Settings,
  forge: Puzzle,
  labels: Tag,
  bom: ListTree,
  costing: Calculator,
  master_data: Boxes,
  products: PackageSearch,
  users: Users,
};

/** Deterministic fallback pool — keeps every pill visually distinct. */
const ICON_POOL: LucideIcon[] = [
  ClipboardList,
  FileText,
  ReceiptText,
  Truck,
  Package,
  Boxes,
  Warehouse,
  Factory,
  Wrench,
  Users,
  Briefcase,
  CalendarDays,
  Landmark,
  Wallet,
  BanknoteArrowDown,
  BanknoteArrowUp,
  CreditCard,
  BarChart3,
  ShieldCheck,
  ClipboardCheck,
  MapPin,
  Route,
  Clock,
  Layers,
  Scale,
  Building2,
  Send,
  Inbox,
  Sparkles,
  Tag,
];

function hashId(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

type FeatureLike = { id: string; label: string };

/** One icon per feature — mapped when known, pooled (unused first) otherwise. */
function uniqueIcons(features: FeatureLike[]): LucideIcon[] {
  const used = new Set<LucideIcon>();
  const start = hashId(features.map((feature) => feature.id).join("|"));
  return features.map((feature, index) => {
    const mapped =
      FEATURE_ICONS[feature.id.toLowerCase()] ??
      iconForFeature(feature.id, feature.label);
    if (!used.has(mapped)) {
      used.add(mapped);
      return mapped;
    }
    for (let step = 0; step < ICON_POOL.length; step += 1) {
      const candidate =
        ICON_POOL[(start + index + step) % ICON_POOL.length] ?? Sparkles;
      if (!used.has(candidate)) {
        used.add(candidate);
        return candidate;
      }
    }
    return Sparkles;
  });
}

function sameRoute(href: string, pathname: string): boolean {
  try {
    const url = new URL(href, "http://authority.local");
    return url.pathname === pathname;
  } catch {
    return href === pathname;
  }
}

/**
 * Feature pills — Mission Control rail entry point (D294 one accent).
 * Horizontal scroll, gliding indicator, staggered entry, one glyph per feature.
 */
export function ModuleFeaturePills({
  moduleKey,
  className,
}: {
  moduleKey?: string;
  className?: string;
}) {
  const pathname = usePathname() ?? "/";
  const { t } = useUiT();
  const { data: registry } = useMeRegistry();
  const mod =
    registry.modules.find((item) => item.key === moduleKey) ??
    registry.modules[0];
  const features = useMemo(() => mod?.features ?? [], [mod]);
  const icons = useMemo(() => uniqueIcons(features), [features]);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [hover, setHover] = useState<number | null>(null);
  const [indicator, setIndicator] = useState({
    left: 0,
    width: 0,
    opacity: 0,
  });

  const activeIndex = useMemo(() => {
    const index = features.findIndex((feature) =>
      sameRoute(feature.href, pathname),
    );
    return index;
  }, [features, pathname]);

  const target = hover ?? (activeIndex >= 0 ? activeIndex : null);

  const placeIndicator = useCallback((index: number | null) => {
    if (index == null) {
      setIndicator((current) =>
        current.opacity === 0 ? current : { ...current, opacity: 0 },
      );
      return;
    }
    const element = itemRefs.current[index];
    if (!element) return;
    setIndicator({
      left: element.offsetLeft,
      width: element.offsetWidth,
      opacity: 1,
    });
  }, []);

  useLayoutEffect(() => {
    placeIndicator(target);
  }, [target, placeIndicator, features.length]);

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => placeIndicator(target));
    observer.observe(list);
    return () => observer.disconnect();
  }, [placeIndicator, target]);

  useEffect(() => {
    if (activeIndex < 0) return;
    const scroller = scrollerRef.current;
    const element = itemRefs.current[activeIndex];
    if (!scroller || !element) return;
    const left =
      element.offsetLeft - scroller.clientWidth / 2 + element.offsetWidth / 2;
    scroller.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [activeIndex]);

  if (features.length === 0) {
    return (
      <section
        className={cn(
          "a-card rounded-[var(--a-radius-lg)] px-4 py-3",
          className,
        )}
        aria-label={t("Fonctionnalités du module")}
      >
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          {t("Aucune fonctionnalité activée pour ce module.")}
        </p>
      </section>
    );
  }

  return (
    <section
      className={cn("rounded-[var(--a-radius-lg)] border-0 bg-transparent p-0", className)}
      aria-label={`${t("Fonctionnalités")} · ${t(mod?.name ?? "Module")}`}
    >
      <div className="flex items-center gap-2">
        <span className="hidden shrink-0 pl-2.5 pr-1 text-[12px] font-semibold uppercase tracking-[0.1em] text-[color:var(--a-title-blue)] md:inline">
          {t(mod?.name ?? "Fonctionnalités")}
        </span>
        <div
          ref={scrollerRef}
          className="a-pill-scroll relative min-w-0 flex-1 overflow-x-auto"
        >
          <div
            ref={listRef}
            className="relative flex w-max items-center gap-1 px-1 py-0.5"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-0 z-0 h-0.5 rounded-full bg-[var(--a-title-icon)] transition-[left,width,opacity] duration-200 ease-[var(--a-ease-out)]"
              style={{
                left: indicator.left,
                width: indicator.width,
                opacity: indicator.opacity,
              }}
            />
            {features.map((feature, index) => {
              const Icon = icons[index] ?? Sparkles;
              const active = index === activeIndex;
              return (
                <Link
                  key={`${feature.id}-${index}`}
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  href={feature.href}
                  prefetch={false}
                  onMouseEnter={() => setHover(index)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(index)}
                  onBlur={() => setHover(null)}
                  className={cn(
                    "a-stagger-in group relative z-[1] inline-flex h-10 shrink-0 items-center gap-2 rounded-[var(--a-radius-pill)] border-0 bg-transparent px-2.5 text-[0.9375rem] font-semibold tracking-[-0.01em] outline-none transition-colors duration-200",
                    "focus-visible:ring-2 focus-visible:ring-[color-mix(in_oklab,var(--a-accent)_40%,transparent)]",
                    "text-[color:var(--a-title-blue)] hover:brightness-110",
                  )}
                  style={{ animationDelay: `${Math.min(index * 25, 300)}ms` }}
                >
                  <Icon
                    className={cn(
                      "size-[1.125rem] shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5",
                      "text-[color:var(--a-title-icon)]",
                    )}
                    strokeWidth={1.8}
                    aria-hidden
                  />
                  <span className="whitespace-nowrap">{feature.label}</span>
                  <span
                    aria-hidden
                    className={cn(
                      "size-1 rounded-full bg-a-accent transition-opacity duration-200",
                      active ? "opacity-100" : "opacity-0",
                    )}
                  />
                </Link>
              );
            })}
          </div>
        </div>
        <span className="a-mono hidden shrink-0 pr-2 text-[10px] text-a-fg-subtle md:inline">
          {features.length}
        </span>
      </div>
    </section>
  );
}
