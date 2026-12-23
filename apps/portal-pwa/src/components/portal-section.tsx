"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AEmptyState } from "@/components/a/a-empty-state";
import { AErrorState } from "@/components/a/a-error-state";
import { ASkeleton } from "@/components/a/a-skeleton";
import { AuthApiUnavailable } from "@/components/a/auth-api-unavailable";
import { PortalShell } from "@/components/portal/portal-shell";
import {
  fetchPortalMe,
  isPortalApiUnavailable,
  shouldHidePortal,
  type PortalMe,
} from "@/lib/customer-portal";
import { RouteParamContext } from "@/lib/use-route-param";
import { portalFeatureEnabled } from "@/lib/portal-features";
import PortalDashboardPage from "@/app/portal/(app)/page";
import PortalClaimDetailPage from "@/app/portal/(app)/claims/[id]/page";
import PortalClaimNewPage from "@/app/portal/(app)/claims/new/page";
import PortalClaimsPage from "@/app/portal/(app)/claims/page";
import PortalDeliveriesPage from "@/app/portal/(app)/deliveries/page";
import PortalDeliveryDetailPage from "@/app/portal/(app)/deliveries/[id]/page";
import PortalDocumentsPage from "@/app/portal/(app)/documents/page";
import PortalMessagesPage from "@/app/portal/(app)/messages/page";
import PortalFinancePage from "@/app/portal/(app)/finance/page";
import PortalFinanceOpenItemPage from "@/app/portal/(app)/finance/[id]/page";
import PortalFinanceInvoicePage from "@/app/portal/(app)/finance/invoices/[id]/page";
import PortalPaymentDeclarationDetailPage from "@/app/portal/(app)/finance/payment-declarations/[id]/page";
import PortalPaymentDeclarationNewPage from "@/app/portal/(app)/finance/payment-declarations/new/page";
import PortalPaymentDeclarationsPage from "@/app/portal/(app)/finance/payment-declarations/page";
import PortalOrdersPage from "@/app/portal/(app)/orders/page";
import PortalOrderDetailPage from "@/app/portal/(app)/orders/[id]/page";
import PortalOrderNewPage from "@/app/portal/(app)/orders/new/page";
import PortalSalubritaPage from "@/app/portal/(app)/salubrita/page";
import PortalSalubritaDetailPage from "@/app/portal/(app)/salubrita/[packDate]/page";
import PortalForgotPasswordPage from "@/app/portal/forgot-password/page";
import PortalLoginPage from "@/app/portal/login/page";
import { matchRoute, type RouteDef } from "@pwa/lib/match-route";

const BASE = "/portal";
const LOGIN_PATH = `${BASE}/login`;

// Ordre important : les segments statiques avant les segments dynamiques.
const ROUTES: RouteDef[] = [
  { segments: [], component: PortalDashboardPage },
  { segments: ["login"], public: true, component: PortalLoginPage },
  {
    segments: ["forgot-password"],
    public: true,
    component: PortalForgotPasswordPage,
  },
  { segments: ["orders"], component: PortalOrdersPage },
  { segments: ["orders", "new"], component: PortalOrderNewPage },
  { segments: ["orders", ":id"], component: PortalOrderDetailPage },
  { segments: ["deliveries"], component: PortalDeliveriesPage },
  { segments: ["deliveries", ":id"], component: PortalDeliveryDetailPage },
  { segments: ["finance"], component: PortalFinancePage },
  {
    segments: ["finance", "payment-declarations"],
    component: PortalPaymentDeclarationsPage,
  },
  {
    segments: ["finance", "payment-declarations", "new"],
    component: PortalPaymentDeclarationNewPage,
  },
  {
    segments: ["finance", "payment-declarations", ":id"],
    component: PortalPaymentDeclarationDetailPage,
  },
  {
    segments: ["finance", "invoices", ":id"],
    component: PortalFinanceInvoicePage,
  },
  { segments: ["finance", ":id"], component: PortalFinanceOpenItemPage },
  { segments: ["claims"], component: PortalClaimsPage },
  { segments: ["claims", "new"], component: PortalClaimNewPage },
  { segments: ["claims", ":id"], component: PortalClaimDetailPage },
  { segments: ["documents"], component: PortalDocumentsPage },
  { segments: ["messages"], component: PortalMessagesPage },
  { segments: ["salubrita"], component: PortalSalubritaPage },
  { segments: ["salubrita", ":packDate"], component: PortalSalubritaDetailPage },
];

type MeResult = { status: number; data: PortalMe | null };

function FullScreenLoading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-a-surface-1 px-[var(--a-space-5)]">
      <ASkeleton className="h-10 w-56" />
      <ASkeleton className="h-40 w-full max-w-md" />
    </div>
  );
}

export function PortalSection() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [me, setMe] = useState<MeResult | null>(null);

  const match = useMemo(() => matchRoute(pathname, BASE, ROUTES), [pathname]);
  const needsAuth = match !== null && !match.def.public;
  const isLogin = pathname.replace(/\/+$/, "") === LOGIN_PATH;

  const loadMe = useCallback(async () => fetchPortalMe(), []);

  useEffect(() => {
    if (isLogin) setMe(null);
  }, [isLogin]);

  useEffect(() => {
    if (!needsAuth || me !== null) return;
    let alive = true;
    void loadMe().then((r) => {
      if (alive) setMe(r);
    });
    return () => {
      alive = false;
    };
  }, [needsAuth, me, loadMe]);

  useEffect(() => {
    if (needsAuth && me && shouldHidePortal(me.status)) {
      router.replace(LOGIN_PATH);
    }
  }, [needsAuth, me, router]);

  if (match === null) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-a-surface-1 px-[var(--a-space-5)]">
        <AErrorState message="Page introuvable." retryable={false} />
        <Link
          href={`${BASE}/`}
          className="inline-flex items-center gap-1.5 text-[length:var(--a-text-sm)] text-a-accent hover:underline"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Accueil du portail
        </Link>
      </main>
    );
  }

  const Page = match.def.component;

  if (match.def.public) {
    return (
      <RouteParamContext.Provider value={match.params}>
        <Page />
      </RouteParamContext.Provider>
    );
  }

  if (me === null) return <FullScreenLoading />;

  if (shouldHidePortal(me.status)) return null;

  if (isPortalApiUnavailable(me.status) || !me.data) {
    return <AuthApiUnavailable />;
  }

  const customerLabel = `${me.data.customer.code} · ${me.data.customer.legalName}`;
  const featureKey = match.def.segments[0];
  const featureBlocked =
    featureKey !== undefined &&
    !portalFeatureEnabled(me.data.features, featureKey);

  return (
    <PortalShell customerLabel={customerLabel} features={me.data.features}>
      {featureBlocked ? (
        <AEmptyState
          title="Fonctionnalité désactivée"
          description="Cette section n'est pas activée pour votre compte. Contactez votre interlocuteur commercial."
          actionLabel="Retour à l'accueil"
          onAction={() => router.push(`${BASE}/`)}
        />
      ) : (
        <RouteParamContext.Provider value={match.params}>
          <Page />
        </RouteParamContext.Provider>
      )}
    </PortalShell>
  );
}
