"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AEmptyState } from "@/components/a/a-empty-state";
import { AErrorState } from "@/components/a/a-error-state";
import { ASkeleton } from "@/components/a/a-skeleton";
import { AuthApiUnavailable } from "@/components/a/auth-api-unavailable";
import { EmployeePortalShell } from "@/components/employee-portal/employee-portal-shell";
import {
  fetchEmployeePortalMe,
  isEmployeePortalApiUnavailable,
  shouldHideEmployeePortal,
  type EmployeePortalMe,
} from "@/lib/employee-portal";
import { RouteParamContext } from "@/lib/use-route-param";
import { portalFeatureEnabled } from "@/lib/portal-features";
import EmployeeHomePage from "@/app/employee-portal/(app)/page";
import EmployeeAvancesPage from "@/app/employee-portal/(app)/avances/page";
import EmployeeBulletinDetailPage from "@/app/employee-portal/(app)/bulletins/[id]/page";
import EmployeeBulletinsPage from "@/app/employee-portal/(app)/bulletins/page";
import EmployeeCaissesPage from "@/app/employee-portal/(app)/caisses/page";
import EmployeeCongesPage from "@/app/employee-portal/(app)/conges/page";
import EmployeeDocumentsPage from "@/app/employee-portal/(app)/documents/page";
import EmployeeEquipementsPage from "@/app/employee-portal/(app)/equipements/page";
import EmployeeMessagesPage from "@/app/employee-portal/(app)/messages/page";
import EmployeePreparationPage from "@/app/employee-portal/(app)/preparation/page";
import EmployeeProfilPage from "@/app/employee-portal/(app)/profil/page";
import EmployeeLoginPage from "@/app/employee-portal/login/page";
import { matchRoute, type RouteDef } from "@pwa/lib/match-route";

const BASE = "/employee-portal";
const LOGIN_PATH = `${BASE}/login`;

const ROUTES: RouteDef[] = [
  { segments: [], component: EmployeeHomePage },
  { segments: ["login"], public: true, component: EmployeeLoginPage },
  { segments: ["preparation"], component: EmployeePreparationPage },
  { segments: ["caisses"], component: EmployeeCaissesPage },
  { segments: ["conges"], component: EmployeeCongesPage },
  { segments: ["equipements"], component: EmployeeEquipementsPage },
  { segments: ["avances"], component: EmployeeAvancesPage },
  { segments: ["bulletins"], component: EmployeeBulletinsPage },
  { segments: ["bulletins", ":id"], component: EmployeeBulletinDetailPage },
  { segments: ["documents"], component: EmployeeDocumentsPage },
  { segments: ["messages"], component: EmployeeMessagesPage },
  { segments: ["profil"], component: EmployeeProfilPage },
];

type MeResult = { status: number; data: EmployeePortalMe | null };

function FullScreenLoading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-a-surface-1 px-[var(--a-space-5)]">
      <ASkeleton className="h-10 w-56" />
      <ASkeleton className="h-40 w-full max-w-md" />
    </div>
  );
}

export function EmployeeSection() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [me, setMe] = useState<MeResult | null>(null);

  const match = useMemo(() => matchRoute(pathname, BASE, ROUTES), [pathname]);
  const needsAuth = match !== null && !match.def.public;
  const isLogin = pathname.replace(/\/+$/, "") === LOGIN_PATH;

  const loadMe = useCallback(async () => fetchEmployeePortalMe(), []);

  // Sur la page de connexion on oublie l'ancienne session (logout/re-login).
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

  // Session invalide : renvoi vers le login (comportement du layout web).
  useEffect(() => {
    if (needsAuth && me && shouldHideEmployeePortal(me.status)) {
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

  if (shouldHideEmployeePortal(me.status)) return null;

  if (isEmployeePortalApiUnavailable(me.status) || !me.data) {
    return <AuthApiUnavailable />;
  }

  const employeeLabel = `${me.data.employee.matricule} · ${me.data.employee.displayName}`;
  const featureKey = match.def.segments[0];
  const featureBlocked =
    featureKey !== undefined &&
    !portalFeatureEnabled(me.data.features, featureKey);

  return (
    <EmployeePortalShell
      employeeLabel={employeeLabel}
      features={me.data.features}
    >
      {featureBlocked ? (
        <AEmptyState
          title="Fonctionnalité désactivée"
          description="Cette section n'est pas activée pour votre compte. Contactez votre responsable RH."
          actionLabel="Retour à l'accueil"
          onAction={() => router.push(`${BASE}/`)}
        />
      ) : (
        <RouteParamContext.Provider value={match.params}>
          <Page />
        </RouteParamContext.Provider>
      )}
    </EmployeePortalShell>
  );
}
