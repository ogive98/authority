"use client";

/**
 * Above-the-fold Mission Control widgets (D296).
 * Below-fold bodies live in `home-widgets-deferred.tsx` for next/dynamic.
 */
import Link from "next/link";
import {
  fetchBusinessMeClient,
  initialsFromName,
} from "@/lib/business-auth";
import { ASkeleton } from "@/components/a/a-skeleton";
import { CountUpText } from "@/components/shell/count-up-text";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useHomeKpis } from "@/hooks/use-home-kpis";
import { useShellT } from "@/stores/locale-store";

function greetingForHour(
  h: number,
  t: (key: import("@/stores/locale-store").ShellMessageKey) => string,
): string {
  if (h < 12) return t("greetMorning");
  if (h < 18) return t("greetAfternoon");
  return t("greetEvening");
}

/** Hero — identity from /me only (no fake KPI). D294 greeting. */
export function HeroContextWidget() {
  const { t } = useShellT();
  const [name, setName] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [pending, setPending] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetchBusinessMeClient();
      if (cancelled) return;
      if (res.ok) {
        setName(res.data.displayName);
        setRole(res.data.roleLabel ?? res.data.roleCode ?? null);
      }
      setPending(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (pending) return <ASkeleton lines={2} />;

  const hour = new Date().getHours();
  const greet = greetingForHour(hour, t);
  const display = name ?? t("operatorFallback");
  const initials = initialsFromName(display, "");

  return (
    <div className="a-glass-card relative flex flex-wrap items-center justify-between gap-4 overflow-hidden p-4 md:p-6">
      <span aria-hidden className="a-hero-glass-shape" />
      <div className="relative flex min-w-0 items-center gap-3.5">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-a-surface-3 text-[15px] font-semibold text-a-fg"
          aria-hidden
        >
          {initials}
        </span>
        <div className="min-w-0">
          <h2 className="text-[length:var(--a-text-xl)] font-semibold tracking-[-0.02em] text-a-fg">
            {greet}, {display.split(" ")[0]}
          </h2>
          <p className="mt-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
            {role ?? t("accountFallback")}
            <span className="text-a-fg-subtle"> · </span>
            <span className="a-mono text-a-fg-subtle">{initials}</span>
          </p>
        </div>
      </div>
      <Link
        href="/account"
        prefetch={false}
        className="a-action-primary relative inline-flex h-10 items-center rounded-full px-4 text-[length:var(--a-text-sm)] font-medium"
      >
        {t("controlCenter")}
      </Link>
    </div>
  );
}

const KPI_LABEL_KEYS: Record<
  import("@/lib/home-kpis").HomeKpiId,
  import("@/stores/locale-store").ShellMessageKey
> = {
  arOpen: "kpiArOpen",
  ordersActive: "kpiOrders",
  ordersDraft: "kpiOrdersDraft",
  ordersConfirmed: "kpiOrdersConfirmed",
  stockLines: "kpiStock",
  stockBalances: "kpiStockBalances",
  stockLots: "kpiStockLots",
  overdue: "kpiOverdue",
  shipmentsActive: "kpiShipmentsActive",
  shipmentsReady: "kpiShipmentsReady",
  shipmentsOut: "kpiShipmentsOut",
  backupTotal: "kpiBackupTotal",
  backupRestorable: "kpiBackupRestorable",
  backupOpenRestores: "kpiBackupOpenRestores",
  backupFailed: "kpiBackupFailed",
  moduleFeatures: "kpiModuleFeatures",
};

/** Live KPI strip — scoped to selected module (D168/D294). Live values only. */
export function HomeKpiStrip() {
  const { t } = useShellT();
  const q = useHomeKpis();

  if (q.isPending && !q.data) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="a-card flex min-h-[7.5rem] flex-col justify-between rounded-[var(--a-radius-md)] p-4"
          >
            <ASkeleton className="h-3 w-24" />
            <ASkeleton className="h-8 w-32" />
            <ASkeleton className="h-3 w-40" />
          </div>
        ))}
      </div>
    );
  }

  const cards = q.data ?? [];
  if (cards.length === 0) return null;

  const cols =
    cards.length === 1
      ? "sm:grid-cols-1 max-w-sm"
      : cards.length === 2
        ? "sm:grid-cols-2"
        : cards.length === 3
          ? "sm:grid-cols-2 xl:grid-cols-3"
          : "sm:grid-cols-2 xl:grid-cols-5";

  return (
    <div className={cn("grid gap-3", cols)}>
      {cards.map((card, index) => {
        const label = t(KPI_LABEL_KEYS[card.id]);
        const muted = card.state !== "ok";
        const isHero = index === 0 && !muted;
        const dotColor =
          index === 1
            ? "var(--a-info)"
            : index === 2
              ? "var(--g-500)"
              : index === 3
                ? "var(--g-400)"
                : "var(--g-300)";
        const hint =
          card.state === "ok"
            ? null
            : card.state === "module_off"
              ? t("kpiModuleOff")
              : card.state === "forbidden"
                ? t("kpiForbidden")
                : card.state === "empty"
                  ? t("kpiEmptyModule")
                  : t("kpiUnavailable");
        return (
          <Link
            key={card.id}
            href={card.href}
            prefetch={false}
            className={cn(
              "a-glass-tile flex min-h-[8.75rem] flex-col justify-between p-5",
              isHero && "sm:col-span-2 xl:col-span-2",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[length:var(--a-text-xs)] font-semibold text-a-fg-muted">
                {label}
              </p>
              <span
                className="mt-1 inline-block size-2 shrink-0 rounded-full"
                style={{ background: dotColor }}
                aria-hidden
              />
            </div>
            <div>
              <p
                className={cn(
                  "a-num-dotted a-tabular whitespace-nowrap font-semibold leading-none tracking-[-0.02em]",
                  isHero ? "text-[length:32px]" : "text-[length:26px]",
                  muted ? "text-a-fg-subtle" : "text-a-fg",
                )}
              >
                <CountUpText value={card.value} />
              </p>
              {hint ? (
                <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {hint}
                </p>
              ) : null}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
