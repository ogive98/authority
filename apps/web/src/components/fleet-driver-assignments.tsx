"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  ABadge, AButton, ADrawer, AEmptyState, AErrorState, AInput,
  APageSection, ASoftTable, ASoftTd, ASoftTh, ASoftThead, ASoftTr,
} from "@/components/a";
import { useMeGrants } from "@/hooks/use-me-grants";
import { softFieldLabel } from "@/lib/d294-ui";
import { useUiT } from "@/lib/i18n/route-labels";
import {
  FLEET_VEHICLE_STATUS_LABELS, FleetDriverRequestError,
  fetchFleetDriverAssignments, fetchFleetDrivers, fetchFleetDriverVehicles,
  updateFleetVehicleDriver,
  type FleetDriverAssignment, type FleetDriverEmployee, type FleetDriverPage,
  type FleetDriverScope, type FleetDriverVehicle,
} from "@/lib/fleet";

type Props = {
  disabled?: boolean;
} & (
  | {
      vehicle: Pick<FleetDriverVehicle, "id" | "status" | "version">;
      employee?: never;
      onVehicleUpdated: (vehicle: FleetDriverVehicle) => void;
    }
  | { employee: FleetDriverEmployee; vehicle?: never; onVehicleUpdated?: never }
);

type DialogState = {
  mode: "assign" | "change" | "remove";
  vehicleId: string | null;
  serial: number;
};

// No automatic refetch/retry: a version must stay the one the operator reviewed.
const readPolicy = {
  retry: false,
  networkMode: "always",
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  staleTime: Infinity,
  gcTime: 0,
} as const;

function invalidPages(pages: FleetDriverPage<{ id: string }>[] = []) {
  const cursors = new Set<string>();
  const ids = new Set<string>();
  for (const page of pages) {
    for (const row of page.items) {
      if (ids.has(row.id)) return true;
      ids.add(row.id);
    }
    if (page.nextCursor !== null) {
      if (cursors.has(page.nextCursor)) return true;
      cursors.add(page.nextCursor);
    }
  }
  return false;
}

function nextPage<T extends { id: string }>(last: FleetDriverPage<T>, pages: FleetDriverPage<T>[]) {
  return invalidPages(pages) ? undefined : last.nextCursor ?? undefined;
}

type PageFeedback = {
  data?: { pages: FleetDriverPage<{ id: string }>[] };
  error: Error | null;
  isPending: boolean;
  isFetching: boolean;
  hasNextPage: boolean;
  fetchNextPage: (options: { cancelRefetch: boolean }) => Promise<unknown>;
};

export function FleetDriverAssignments(props: Props) {
  const { t, locale } = useUiT();
  const grantsQuery = useMeGrants();
  const allowed = grantsQuery.grants?.has("fleet.assign") === true;
  const scope: FleetDriverScope = props.vehicle
    ? { vehicleId: props.vehicle.id }
    : { employeeId: props.employee.id };
  const scopeId = props.vehicle?.id ?? props.employee!.id;
  const [epoch, setEpoch] = useState(0);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [driverQ, setDriverQ] = useState("");
  const [vehicleQ, setVehicleQ] = useState("");
  const [selectedDriver, setSelectedDriver] = useState<FleetDriverEmployee | null>(null);
  const [confirmedTransfer, setConfirmedTransfer] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const [formError, setFormError] = useState<Error | null>(null);
  const [reloaded, setReloaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<{
    vehicle: FleetDriverVehicle;
    employee: FleetDriverEmployee | null;
  } | null>(null);
  const operation = useRef(0);
  const busyRef = useRef(false);
  const serial = useRef(0);
  const mounted = useRef(true);
  const context = `${grantsQuery.data?.companyId ?? ""}:${props.vehicle ? "vehicle" : "employee"}:${scopeId}:${allowed}`;
  const contextRef = useRef(context);
  contextRef.current = context;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; operation.current += 1; };
  }, []);

  const baseKey = ["fleet-driver-panel", context, props.vehicle?.version, props.employee?.status, epoch];
  const current = useInfiniteQuery({
    ...readPolicy,
    queryKey: [...baseKey, "current"],
    enabled: allowed,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => fetchFleetDriverAssignments(scope, { currentOnly: true, cursor: pageParam, signal }),
    getNextPageParam: nextPage<FleetDriverAssignment>,
  });
  const history = useInfiniteQuery({
    ...readPolicy,
    queryKey: [...baseKey, "history"],
    enabled: allowed,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => fetchFleetDriverAssignments(scope, { cursor: pageParam, signal }),
    getNextPageParam: nextPage<FleetDriverAssignment>,
  });
  const choosingVehicle = dialog?.mode === "assign" && !!props.employee;
  const choosingDriver = !!dialog && dialog.mode !== "remove" && !choosingVehicle;
  const drivers = useInfiniteQuery({
    ...readPolicy,
    queryKey: [...baseKey, "drivers", dialog?.serial, driverQ],
    enabled: allowed && choosingDriver,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => fetchFleetDrivers({ q: driverQ, cursor: pageParam, signal }),
    getNextPageParam: nextPage<FleetDriverEmployee>,
  });
  const vehicles = useInfiniteQuery({
    ...readPolicy,
    queryKey: [...baseKey, "vehicles", dialog?.serial, vehicleQ],
    enabled: allowed && choosingVehicle,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => fetchFleetDriverVehicles({ q: vehicleQ, cursor: pageParam, signal }),
    getNextPageParam: nextPage<FleetDriverVehicle>,
  });
  const vehicleState = useQuery({
    ...readPolicy,
    queryKey: ["fleet-driver-vehicle-state", context, dialog?.serial, dialog?.vehicleId],
    enabled: allowed && !!dialog?.vehicleId,
    queryFn: async ({ signal }) => {
      const id = dialog!.vehicleId!;
      const result = await fetchFleetDriverVehicles({ id, signal });
      if (result.items.length === 0) {
        throw new FleetDriverRequestError("Véhicule introuvable.", 404, "FLT.NOT_FOUND");
      }
      if (result.items.length !== 1 || result.items[0].id !== id || result.nextCursor !== null) {
        throw new FleetDriverRequestError("Réponse serveur invalide. Rechargez l’état.", 200);
      }
      return result.items[0];
    },
  });

  const reviewedVehicle = vehicleState.data;
  const targetDriver = choosingVehicle ? props.employee! : selectedDriver;
  const removing = dialog?.mode === "remove";
  const transfer = !removing && !!targetDriver && !!reviewedVehicle?.currentDriver &&
    reviewedVehicle.currentDriver.employeeId !== targetDriver.id;
  const driverInactive = !removing && targetDriver?.status !== "ACTIVE";
  const archived = reviewedVehicle?.status === "ARCHIVED";
  const locked = busy || !!props.disabled;
  const canSave = allowed && !!dialog?.vehicleId && !!reviewedVehicle &&
    !locked && !vehicleState.isFetching && !vehicleState.error && !needsReload &&
    (removing ? !!reviewedVehicle.currentDriver : !!targetDriver && !driverInactive && !archived) &&
    (!transfer || confirmedTransfer);
  const currentRows = current.data?.pages.flatMap((page) => page.items) ?? [];
  const historyRows = history.data?.pages.flatMap((page) => page.items) ?? [];
  const driverOptions = drivers.data?.pages.flatMap((page) => page.items).filter((row) => row.status === "ACTIVE") ?? [];
  const vehicleOptions = vehicles.data?.pages.flatMap((page) => page.items) ?? [];

  function errorMessage(error: Error) {
    if (error instanceof FleetDriverRequestError) {
      const messages: Record<string, string> = {
        "FLT.VERSION_CONFLICT": "Le véhicule a changé. Votre sélection est conservée : rechargez l’état puis confirmez à nouveau.",
        "FLT.NOT_FOUND": "Véhicule introuvable.",
        "FLT.INVALID_DRIVER": "Ce salarié est absent, inactif ou hors société. Choisissez un salarié actif.",
        "FLT.VEHICLE_NOT_ACTIVE": "Véhicule archivé : nouvelle affectation interdite, retrait autorisé.",
      };
      const message = t(messages[error.code ?? ""] ?? error.message);
      return `${error.code ? `${error.code} — ` : ""}${error.status ? `HTTP ${error.status} — ` : ""}${message}`;
    }
    return t(error.message || "Impossible de charger les affectations.");
  }

  function openDialog(mode: DialogState["mode"], vehicleId: string | null) {
    if (busyRef.current || props.disabled) return;
    setDialog({ mode, vehicleId, serial: ++serial.current });
    setDriverQ("");
    setVehicleQ("");
    setSelectedDriver(null);
    setConfirmedTransfer(false);
    setNeedsReload(false);
    setFormError(null);
    setReloaded(false);
    setSuccess(null);
  }

  function closeDialog() {
    if (busyRef.current || vehicleState.isFetching) return;
    operation.current += 1;
    setDialog(null);
  }

  async function reloadVehicle() {
    if (busyRef.current || vehicleState.isFetching || !dialog?.vehicleId) return;
    busyRef.current = true;
    setBusy(true);
    setNeedsReload(true);
    setReloaded(false);
    setConfirmedTransfer(false);
    const token = ++operation.current;
    const startContext = context;
    try {
      const result = await vehicleState.refetch({ cancelRefetch: false });
      if (!mounted.current || operation.current !== token || contextRef.current !== startContext) return;
      if (result.error || !result.data) {
        setFormError(result.error ?? new Error("Réponse serveur invalide. Rechargez l’état."));
        return;
      }
      setFormError(null);
      setNeedsReload(false);
      setReloaded(true);
    } finally {
      if (mounted.current && operation.current === token) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }

  async function save() {
    if (busyRef.current || !canSave || !reviewedVehicle) return;
    busyRef.current = true;
    setBusy(true);
    setFormError(null);
    const token = ++operation.current;
    const startContext = context;
    const target = removing ? null : targetDriver;
    try {
      const result = await updateFleetVehicleDriver(reviewedVehicle.id, {
        version: reviewedVehicle.version,
        employeeId: target?.id ?? null,
      });
      if (!mounted.current || operation.current !== token || contextRef.current !== startContext) return;
      props.onVehicleUpdated?.(result.vehicle);
      setSuccess({ vehicle: result.vehicle, employee: target });
      setDialog(null);
      setEpoch((value) => value + 1);
    } catch (error) {
      if (!mounted.current || operation.current !== token || contextRef.current !== startContext) return;
      setFormError(error instanceof Error ? error : new Error("Connexion interrompue. Rechargez l’état avant de confirmer."));
      // Even an interrupted response may follow a committed PATCH. Never retry it automatically.
      setNeedsReload(true);
      setReloaded(false);
      setConfirmedTransfer(false);
    } finally {
      if (mounted.current && operation.current === token) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }

  const linkClass = "text-a-accent underline-offset-2 hover:underline";
  function employeeLink(employee: FleetDriverEmployee): ReactNode {
    return <Link className={linkClass} href={`/hr/employees/${employee.id}`}>{employee.displayName} · {employee.matricule}</Link>;
  }
  function vehicleLink(vehicle: Pick<FleetDriverVehicle, "id" | "code" | "plate">): ReactNode {
    return <Link className={linkClass} href={`/fleet/${vehicle.id}`}>{vehicle.code} · {vehicle.plate}</Link>;
  }
  function date(value: string) {
    return <time dateTime={value}>{new Date(value).toLocaleString(locale)}</time>;
  }
  function feedback(query: PageFeedback, empty: string) {
    const invalid = invalidPages(query.data?.pages);
    return (
      <div className="space-y-2" aria-live="polite">
        {query.isFetching && <p className="text-a-fg-muted">{t("Chargement…")}</p>}
        {query.error && <AErrorState title={t("Chargement impossible")} message={errorMessage(query.error)} />}
        {invalid && <AErrorState title={t("Chargement impossible")} message={t("Pagination incohérente. Rechargez la liste.")} />}
        {!query.isPending && !query.error && !invalid && query.data?.pages.every((page) => !page.items.length) && (
          <AEmptyState title={t(empty)} />
        )}
        {query.hasNextPage && !invalid && !query.error && (
          <AButton type="button" variant="secondary" size="sm" disabled={locked || query.isFetching}
            onClick={() => { if (!busyRef.current && !query.isFetching) void query.fetchNextPage({ cancelRefetch: false }); }}>
            {t("Charger la suite")}
          </AButton>
        )}
      </div>
    );
  }

  if (!allowed) return null;

  return (
    <APageSection
      title={t(props.vehicle ? "Livreur affecté" : "Véhicules affectés")}
      description={t("Un livreur par véhicule, plusieurs véhicules par salarié. Affectations indépendantes des tournées ; dates enregistrées par le serveur.")}
      action={
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <AButton type="button" variant="secondary" size="sm"
            disabled={locked || !!dialog || props.vehicle?.status === "ARCHIVED" || (!!props.employee && props.employee.status !== "ACTIVE")}
            onClick={() => openDialog("assign", props.vehicle?.id ?? null)}>
            {t(props.vehicle ? "Affecter / changer le livreur" : "Affecter un véhicule")}
          </AButton>
          <AButton type="button" variant="ghost" size="sm" disabled={locked || !!dialog || current.isFetching || history.isFetching}
            onClick={() => { if (!busyRef.current) setEpoch((value) => value + 1); }}>
            {t("Recharger les listes")}
          </AButton>
        </div>
      }
    >
      {success && (
        <p role="status" className="text-[length:var(--a-text-sm)] text-a-success-fg">
          {t(success.employee ? "Affectation enregistrée." : "Livreur retiré.")} {vehicleLink(success.vehicle)}
          {success.employee && <> — {employeeLink(success.employee)}</>}
        </p>
      )}
      {props.employee && props.employee.status !== "ACTIVE" && (
        <p className="text-a-fg-muted">{t("Salarié inactif : aucune nouvelle affectation vers lui. Retrait et réaffectation restent possibles.")}</p>
      )}
      {props.vehicle?.status === "ARCHIVED" && (
        <p className="text-a-fg-muted">{t("Véhicule archivé : nouvelle affectation interdite, retrait autorisé.")}</p>
      )}
      <h3 className="text-[length:var(--a-text-sm)] font-medium">{t(props.vehicle ? "Affectation courante" : "Véhicules courants")}</h3>
      {!invalidPages(current.data?.pages) && currentRows.length > 0 && (
        <ASoftTable>
          <ASoftThead><ASoftTr>
            <ASoftTh>{t("Véhicule")}</ASoftTh><ASoftTh>{t("Livreur")}</ASoftTh>
            <ASoftTh>{t("Début")}</ASoftTh><ASoftTh>{t("Actions")}</ASoftTh>
          </ASoftTr></ASoftThead>
          <tbody>{currentRows.map((row) => (
            <ASoftTr key={row.id}>
              <ASoftTd>{vehicleLink(row.vehicle)}<div><ABadge tone="neutral">{t(FLEET_VEHICLE_STATUS_LABELS[row.vehicle.status])}</ABadge></div></ASoftTd>
              <ASoftTd>{employeeLink(row.employee)}{row.employee.status !== "ACTIVE" && <div>{t("Salarié inactif")}</div>}</ASoftTd>
              <ASoftTd className="a-mono a-tabular">{date(row.assignedAt)}</ASoftTd>
              <ASoftTd><div className="flex flex-wrap gap-2">
                <AButton type="button" variant="secondary" size="sm" disabled={locked || !!dialog || !!current.error || row.vehicle.status === "ARCHIVED"}
                  onClick={() => openDialog("change", row.vehicleId)}>{t("Changer le livreur")}</AButton>
                <AButton type="button" variant="ghost" size="sm" disabled={locked || !!dialog || !!current.error}
                  onClick={() => openDialog("remove", row.vehicleId)}>{t("Retirer")}</AButton>
              </div></ASoftTd>
            </ASoftTr>
          ))}</tbody>
        </ASoftTable>
      )}
      {feedback(current, props.vehicle ? "Aucun livreur affecté" : "Aucun véhicule affecté")}
      <h3 className="text-[length:var(--a-text-sm)] font-medium">{t("Historique des livreurs affectés")}</h3>
      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">{t("Nom et matricule conservés à la date d’affectation. Les liens ouvrent les fiches actuelles.")}</p>
      {!invalidPages(history.data?.pages) && historyRows.length > 0 && (
        <ASoftTable>
          <ASoftThead><ASoftTr>
            <ASoftTh>{t("Véhicule")}</ASoftTh><ASoftTh>{t("Livreur")}</ASoftTh>
            <ASoftTh>{t("Début")}</ASoftTh><ASoftTh>{t("Fin")}</ASoftTh>
          </ASoftTr></ASoftThead>
          <tbody>{historyRows.map((row) => (
            <ASoftTr key={row.id}>
              <ASoftTd>{vehicleLink(row.vehicle)}</ASoftTd>
              <ASoftTd><Link className={linkClass} href={`/hr/employees/${row.employeeId}`}>{row.employeeName} · {row.employeeMatricule}</Link></ASoftTd>
              <ASoftTd className="a-mono a-tabular">{date(row.assignedAt)}</ASoftTd>
              <ASoftTd className="a-mono a-tabular">{row.releasedAt ? date(row.releasedAt) : <ABadge tone="success">{t("En cours")}</ABadge>}</ASoftTd>
            </ASoftTr>
          ))}</tbody>
        </ASoftTable>
      )}
      {feedback(history, "Aucun historique d’affectation livreur")}

      <ADrawer open={!!dialog} onOpenChange={(open) => { if (!open) closeDialog(); }}
        title={t(removing ? "Retirer le livreur" : "Affecter un livreur")}
        description={t("Les dates sont prises au moment de la confirmation, sans antidatage.")}>
        {dialog && (
          <form
            onSubmit={(event) => { event.preventDefault(); void save(); }}
            onClickCapture={(event) => {
              // A disabled fieldset does not disable links. Keep the dialog in place during PATCH/reload.
              if (busyRef.current && event.target instanceof Element && event.target.closest("a")) event.preventDefault();
            }}
          >
            <fieldset disabled={locked} className="min-w-0 space-y-4 text-[length:var(--a-text-sm)]">
              {choosingVehicle && (
                <>
                  <p>{t("Livreur destinataire")} : {employeeLink(props.employee!)}</p>
                  <label className="block space-y-1.5"><span className={softFieldLabel}>{t("Rechercher un véhicule (code ou plaque)")}</span>
                    <AInput value={vehicleQ} onChange={(event) => {
                      setVehicleQ(event.target.value);
                      setDialog({ ...dialog, vehicleId: null });
                      setConfirmedTransfer(false);
                      setFormError(null);
                      setNeedsReload(false);
                      setReloaded(false);
                    }} />
                  </label>
                  {!invalidPages(vehicles.data?.pages) && !vehicles.error && (
                    <div className="max-h-64 space-y-1 overflow-y-auto" role="group" aria-label={t("Choisir un véhicule")}>
                      {vehicleOptions.map((row) => (
                        <label key={row.id} className="flex items-start gap-2 rounded-[var(--a-radius-sm)] bg-a-surface-3 p-3">
                          <input type="radio" name="assignmentVehicle" checked={dialog.vehicleId === row.id} disabled={row.status === "ARCHIVED" || vehicleState.isFetching}
                            onChange={() => { setDialog({ ...dialog, vehicleId: row.id }); setConfirmedTransfer(false); setNeedsReload(false); setFormError(null); setReloaded(false); }} />
                          <span>{row.code} · {row.plate} — {t(FLEET_VEHICLE_STATUS_LABELS[row.status])}
                            <span className="block text-a-fg-muted">{row.currentDriver ? `${row.currentDriver.employeeName} · ${row.currentDriver.employeeMatricule}` : t("Aucun livreur affecté")}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                  {feedback(vehicles, "Aucun véhicule trouvé")}
                  <AButton type="button" variant="ghost" size="sm" disabled={locked || vehicles.isFetching}
                    onClick={() => setEpoch((value) => value + 1)}>{t("Recharger les listes")}</AButton>
                </>
              )}
              {dialog.vehicleId && (
                <div className="space-y-2 rounded-[var(--a-radius-md)] bg-a-surface-3 p-3">
                  {vehicleState.isFetching && <p role="status">{t("Chargement…")}</p>}
                  {vehicleState.error && <AErrorState title={t("Chargement impossible")} message={errorMessage(vehicleState.error)} />}
                  {reviewedVehicle && <>
                    <p>{vehicleLink(reviewedVehicle)} — {t(FLEET_VEHICLE_STATUS_LABELS[reviewedVehicle.status])}</p>
                    <p>{t("Livreur courant")} : {reviewedVehicle.currentDriver
                      ? <Link className={linkClass} href={`/hr/employees/${reviewedVehicle.currentDriver.employeeId}`}>{reviewedVehicle.currentDriver.employeeName} · {reviewedVehicle.currentDriver.employeeMatricule}</Link>
                      : t("Aucun livreur affecté")}</p>
                    <p className="a-mono">{t("Version")} : {reviewedVehicle.version}</p>
                  </>}
                  <AButton type="button" variant="secondary" size="sm" disabled={locked || vehicleState.isFetching}
                    onClick={() => void reloadVehicle()}>{t("Recharger l’état / version")}</AButton>
                  {reloaded && <p role="status">{t("État rechargé. Vérifiez la sélection et confirmez à nouveau.")}</p>}
                </div>
              )}
              {choosingDriver && (
                <>
                  <label className="block space-y-1.5"><span className={softFieldLabel}>{t("Rechercher un salarié actif (nom ou matricule)")}</span>
                    <AInput value={driverQ} onChange={(event) => { setDriverQ(event.target.value); setSelectedDriver(null); setConfirmedTransfer(false); }} />
                  </label>
                  <p className="text-a-fg-muted">{t("Tous les salariés actifs de la société sont proposés, sans filtre de poste.")}</p>
                  {!invalidPages(drivers.data?.pages) && !drivers.error && (
                    <div className="max-h-64 space-y-1 overflow-y-auto" role="group" aria-label={t("Choisir un livreur")}>
                      {driverOptions.map((row) => (
                        <label key={row.id} className="flex items-center gap-2 rounded-[var(--a-radius-sm)] bg-a-surface-3 p-3">
                          <input type="radio" name="assignmentDriver" checked={selectedDriver?.id === row.id}
                            onChange={() => { setSelectedDriver(row); setConfirmedTransfer(false); }} />
                          <span>{row.displayName} · {row.matricule}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {feedback(drivers, "Aucun salarié actif trouvé")}
                  <AButton type="button" variant="ghost" size="sm" disabled={locked || drivers.isFetching}
                    onClick={() => setEpoch((value) => value + 1)}>{t("Recharger les listes")}</AButton>
                </>
              )}
              {!removing && targetDriver && <p>{t("Livreur sélectionné")} : {employeeLink(targetDriver)}</p>}
              {!removing && archived && <p role="alert" className="text-a-warning-fg">{t("Véhicule archivé : nouvelle affectation interdite, retrait autorisé.")}</p>}
              {!removing && targetDriver && driverInactive && <p role="alert" className="text-a-warning-fg">{t("Salarié inactif : aucune nouvelle affectation vers lui. Retrait et réaffectation restent possibles.")}</p>}
              {removing && <p>{t("Confirmer le retrait du livreur courant de ce véhicule ? L’historique sera conservé.")}</p>}
              {transfer && (
                <div className="space-y-2 rounded-[var(--a-radius-md)] bg-a-warning-soft p-3 text-a-warning-fg">
                  <p>{t("Ce véhicule est déjà affecté à un autre salarié. La confirmation terminera son affectation et attribuera le véhicule au livreur sélectionné.")}</p>
                  <label className="flex items-start gap-2"><input type="checkbox" checked={confirmedTransfer} onChange={(event) => setConfirmedTransfer(event.target.checked)} />
                    <span>{t("Je confirme cette réaffectation.")}</span>
                  </label>
                </div>
              )}
              {formError && <AErrorState title={t("Affectation non confirmée")} message={errorMessage(formError)} />}
              {needsReload && <p role="alert">{t("Votre sélection est conservée. Rechargez l’état avant une nouvelle confirmation.")}</p>}
              <div className="flex justify-end gap-2">
                <AButton type="button" variant="secondary" disabled={locked || vehicleState.isFetching} onClick={closeDialog}>{t("Annuler")}</AButton>
                <AButton type="submit" disabled={!canSave}>{t(busy ? "Enregistrement…" : "Confirmer")}</AButton>
              </div>
            </fieldset>
          </form>
        )}
      </ADrawer>
    </APageSection>
  );
}
