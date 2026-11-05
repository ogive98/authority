"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  APageBody,
  AScreenHeader,
  ASkeleton,
  ATabs,
  AInput,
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
import { softSelect } from "@/lib/d294-ui";
import { fetchEmployees, type HrEmployee } from "@/lib/hr";
import {
  approveClose,
  confirmCollection,
  createClose,
  createCollection,
  fetchCloses,
  fetchCollections,
  fetchVariances,
  type CashClose,
  type CashCollection,
} from "@/lib/cash";

type Tab = "collections" | "close" | "variances";

const TABS = [
  { id: "collections", label: "Encaissements" },
  { id: "close", label: "Clôture caisse" },
  { id: "variances", label: "Écarts" },
] as const;

type LoadState<T> =
  | { kind: "loading" }
  | { kind: "ok"; items: T[] }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

const PAGE_SIZE = 100;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMOUNT_RE = /^\d+(?:\.\d{1,3})?$/;

const COLLECTION_LABELS: Record<CashCollection["status"], string> = {
  DRAFT: "Brouillon",
  CONFIRMED: "Confirmé",
};

const CLOSE_LABELS: Record<CashClose["status"], string> = {
  CLOSED: "Clôturée",
  PENDING_APPROVAL: "À approuver",
  APPROVED: "Approuvée",
};

function money(value: string | number): string {
  return `${Number(value).toLocaleString("fr-TN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} TND`;
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("fr-TN", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function toState<T>(
  res:
    | { ok: true; data: { items: T[] } }
    | { ok: false; status: number; message: string },
): LoadState<T> {
  if (!res.ok) {
    return res.status === 403
      ? { kind: "forbidden", message: res.message }
      : { kind: "error", message: res.message };
  }
  return { kind: "ok", items: res.data.items };
}

function CashWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const tab: Tab =
    rawTab === "close" || rawTab === "variances" ? rawTab : "collections";

  const [collections, setCollections] = useState<LoadState<CashCollection>>({
    kind: "loading",
  });
  const [closes, setCloses] = useState<LoadState<CashClose>>({
    kind: "loading",
  });
  const [variances, setVariances] = useState<LoadState<CashClose>>({
    kind: "loading",
  });
  const [drivers, setDrivers] = useState<HrEmployee[]>([]);
  const [drawer, setDrawer] = useState<"collection" | "close" | null>(() =>
    searchParams.get("create") === "1" ? "collection" : null,
  );
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [collectionForm, setCollectionForm] = useState(() => {
    const amount = searchParams.get("amount") ?? "";
    const driverId = searchParams.get("driverId") ?? "";
    return {
      driverId: UUID_RE.test(driverId) ? driverId : "",
      amount: AMOUNT_RE.test(amount) ? amount : "",
      collectedAt: "",
    };
  });
  const [closeForm, setCloseForm] = useState({
    expectedAmt: "",
    actualAmt: "",
    closedAt: "",
  });

  const loadCollections = useCallback(async () => {
    setCollections({ kind: "loading" });
    setCollections(toState(await fetchCollections({ take: PAGE_SIZE })));
  }, []);

  const loadCloses = useCallback(async () => {
    setCloses({ kind: "loading" });
    setCloses(toState(await fetchCloses({ take: PAGE_SIZE })));
  }, []);

  const loadVariances = useCallback(async () => {
    setVariances({ kind: "loading" });
    setVariances(toState(await fetchVariances({ take: PAGE_SIZE })));
  }, []);

  useEffect(() => {
    if (tab === "collections") void loadCollections();
    else if (tab === "close") void loadCloses();
    else void loadVariances();
  }, [tab, loadCollections, loadCloses, loadVariances]);

  useEffect(() => {
    let cancelled = false;
    void fetchEmployees(undefined, "ACTIVE").then((res) => {
      if (!cancelled && res.ok) setDrivers(res.data.items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function setTab(id: string) {
    router.replace(id === "collections" ? "/cash" : `/cash?tab=${id}`);
  }

  async function onCreateCollection() {
    if (!collectionForm.driverId) {
      setFormError("Sélectionnez un livreur.");
      return;
    }
    setBusy(true);
    setFormError(null);
    const res = await createCollection({
      driverId: collectionForm.driverId,
      amount: Number(collectionForm.amount),
      collectedAt: collectionForm.collectedAt
        ? new Date(collectionForm.collectedAt).toISOString()
        : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawer(null);
    setCollectionForm({ driverId: "", amount: "", collectedAt: "" });
    void loadCollections();
    if (searchParams.get("create") === "1") router.replace("/cash");
  }

  async function onConfirm(collection: CashCollection) {
    setActionError(null);
    const res = await confirmCollection(collection.id);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    void loadCollections();
  }

  async function onCreateClose() {
    setBusy(true);
    setFormError(null);
    const res = await createClose({
      expectedAmt: Number(closeForm.expectedAmt),
      actualAmt: Number(closeForm.actualAmt),
      closedAt: closeForm.closedAt
        ? new Date(closeForm.closedAt).toISOString()
        : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setDrawer(null);
    setCloseForm({ expectedAmt: "", actualAmt: "", closedAt: "" });
    void loadCloses();
    void loadVariances();
  }

  async function onApprove(close: CashClose) {
    setActionError(null);
    const res = await approveClose(close.id);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    void loadVariances();
  }

  const count =
    tab === "collections"
      ? collections.kind === "ok"
        ? collections.items.length
        : 0
      : tab === "close"
        ? closes.kind === "ok"
          ? closes.items.length
          : 0
        : variances.kind === "ok"
          ? variances.items.length
          : 0;

  const description =
    tab === "collections"
      ? `${count} encaissement${count > 1 ? "s" : ""}`
      : tab === "close"
        ? `${count} clôture${count > 1 ? "s" : ""}`
        : `${count} écart${count > 1 ? "s" : ""} de caisse`;

  return (
    <>
      <AScreenHeader
        kicker="Caisse"
        title="Recouvrement caisse"
        description={description}
        primary={
          tab === "collections" ? (
            <AButton
              onClick={() => {
                setFormError(null);
                setDrawer("collection");
              }}
            >
              Nouvel encaissement
            </AButton>
          ) : tab === "close" ? (
            <AButton
              onClick={() => {
                setFormError(null);
                setDrawer("close");
              }}
            >
              Clôturer la caisse
            </AButton>
          ) : undefined
        }
      />
      <APageBody>
        <ATabs
          items={TABS}
          value={tab}
          onValueChange={setTab}
          variant="underline"
          ariaLabel="Onglets caisse"
        />

        {actionError ? (
          <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {actionError}
          </p>
        ) : null}

        {tab === "collections" && (
          collections.kind === "loading" ? (
            <ASkeleton />
          ) : collections.kind === "forbidden" ? (
            <AForbiddenState message={collections.message} />
          ) : collections.kind === "error" ? (
            <AErrorState
              message={collections.message}
              retryable
              onRetry={() => void loadCollections()}
            />
          ) : collections.items.length === 0 ? (
            <AEmptyState
              title="Aucun encaissement"
              description="Enregistrez la remise d'un livreur pour commencer."
            />
          ) : (
            <ASoftTable className="min-w-[48rem]">
              <ASoftThead>
                <tr>
                  <ASoftTh>Numéro</ASoftTh>
                  <ASoftTh>Date</ASoftTh>
                  <ASoftTh>Livreur</ASoftTh>
                  <ASoftTh>Montant</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                  <ASoftTh>Action</ASoftTh>
                </tr>
              </ASoftThead>
              <tbody>
                {collections.items.map((item) => (
                  <ASoftTr key={item.id}>
                    <ASoftTd className="a-mono">{item.number}</ASoftTd>
                    <ASoftTd className="text-a-fg-subtle">
                      {when(item.collectedAt)}
                    </ASoftTd>
                    <ASoftTd>{item.driverName ?? item.driverId.slice(0, 8)}</ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {money(item.amount)}
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge
                        tone={item.status === "CONFIRMED" ? "success" : "warning"}
                      >
                        {COLLECTION_LABELS[item.status]}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd>
                      {item.status === "DRAFT" ? (
                        <AButton
                          size="sm"
                          variant="secondary"
                          onClick={() => void onConfirm(item)}
                        >
                          Confirmer
                        </AButton>
                      ) : (
                        "—"
                      )}
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )
        )}

        {tab === "close" && (
          closes.kind === "loading" ? (
            <ASkeleton />
          ) : closes.kind === "forbidden" ? (
            <AForbiddenState message={closes.message} />
          ) : closes.kind === "error" ? (
            <AErrorState
              message={closes.message}
              retryable
              onRetry={() => void loadCloses()}
            />
          ) : closes.items.length === 0 ? (
            <AEmptyState
              title="Aucune clôture"
              description="Clôturez la caisse en fin de journée pour suivre les écarts."
            />
          ) : (
            <ASoftTable className="min-w-[52rem]">
              <ASoftThead>
                <tr>
                  <ASoftTh>Numéro</ASoftTh>
                  <ASoftTh>Date</ASoftTh>
                  <ASoftTh>Caissier</ASoftTh>
                  <ASoftTh>Attendu</ASoftTh>
                  <ASoftTh>Réel</ASoftTh>
                  <ASoftTh>Écart</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                </tr>
              </ASoftThead>
              <tbody>
                {closes.items.map((item) => (
                  <ASoftTr key={item.id}>
                    <ASoftTd className="a-mono">{item.number}</ASoftTd>
                    <ASoftTd className="text-a-fg-subtle">
                      {when(item.closedAt)}
                    </ASoftTd>
                    <ASoftTd>
                      {item.cashierName ?? item.cashierId.slice(0, 8)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {money(item.expectedAmt)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {money(item.actualAmt)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      {money(item.variance)}
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge
                        tone={
                          item.status === "PENDING_APPROVAL"
                            ? "warning"
                            : "success"
                        }
                      >
                        {CLOSE_LABELS[item.status]}
                      </ABadge>
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )
        )}

        {tab === "variances" && (
          variances.kind === "loading" ? (
            <ASkeleton />
          ) : variances.kind === "forbidden" ? (
            <AForbiddenState message={variances.message} />
          ) : variances.kind === "error" ? (
            <AErrorState
              message={variances.message}
              retryable
              onRetry={() => void loadVariances()}
            />
          ) : variances.items.length === 0 ? (
            <AEmptyState
              title="Aucun écart"
              description="Les clôtures sans écart ne remontent pas ici."
            />
          ) : (
            <ASoftTable className="min-w-[52rem]">
              <ASoftThead>
                <tr>
                  <ASoftTh>Numéro</ASoftTh>
                  <ASoftTh>Date</ASoftTh>
                  <ASoftTh>Caissier</ASoftTh>
                  <ASoftTh>Écart</ASoftTh>
                  <ASoftTh>Statut</ASoftTh>
                  <ASoftTh>Action</ASoftTh>
                </tr>
              </ASoftThead>
              <tbody>
                {variances.items.map((item) => (
                  <ASoftTr key={item.id}>
                    <ASoftTd className="a-mono">{item.number}</ASoftTd>
                    <ASoftTd className="text-a-fg-subtle">
                      {when(item.closedAt)}
                    </ASoftTd>
                    <ASoftTd>
                      {item.cashierName ?? item.cashierId.slice(0, 8)}
                    </ASoftTd>
                    <ASoftTd className="a-mono a-tabular">
                      <ABadge tone={Number(item.variance) < 0 ? "danger" : "warning"}>
                        {money(item.variance)}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd>
                      <ABadge
                        tone={
                          item.status === "PENDING_APPROVAL"
                            ? "warning"
                            : "success"
                        }
                      >
                        {CLOSE_LABELS[item.status]}
                      </ABadge>
                    </ASoftTd>
                    <ASoftTd>
                      {item.status === "PENDING_APPROVAL" ? (
                        <AButton
                          size="sm"
                          variant="secondary"
                          onClick={() => void onApprove(item)}
                        >
                          Approuver
                        </AButton>
                      ) : (
                        "—"
                      )}
                    </ASoftTd>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )
        )}
      </APageBody>

      <ADrawer
        open={drawer === "collection"}
        onOpenChange={(open) => {
          if (open) return;
          setDrawer(null);
          if (searchParams.get("create") === "1") router.replace("/cash");
        }}
        title="Nouvel encaissement"
        description="Remise de caisse par un livreur"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <AButton variant="secondary" onClick={() => setDrawer(null)}>
              Annuler
            </AButton>
            <AButton onClick={() => void onCreateCollection()} disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </AButton>
          </div>
        }
      >
        <div className="space-y-5 p-4">
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <AFormSection title="Remise">
            <AField label="Livreur">
              <select
                className={softSelect}
                value={collectionForm.driverId}
                onChange={(e) =>
                  setCollectionForm({
                    ...collectionForm,
                    driverId: e.target.value,
                  })
                }
              >
                <option value="">Sélectionner…</option>
                {drivers.map((driver) => (
                  <option key={driver.id} value={driver.id}>
                    {driver.displayName}
                  </option>
                ))}
              </select>
            </AField>
            <AField label="Montant (TND)">
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={collectionForm.amount}
                onChange={(e) =>
                  setCollectionForm({
                    ...collectionForm,
                    amount: e.target.value,
                  })
                }
              />
            </AField>
            <AField label="Date de collecte (optionnel)">
              <AInput
                type="date"
                value={collectionForm.collectedAt}
                onChange={(e) =>
                  setCollectionForm({
                    ...collectionForm,
                    collectedAt: e.target.value,
                  })
                }
              />
            </AField>
          </AFormSection>
        </div>
      </ADrawer>

      <ADrawer
        open={drawer === "close"}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        title="Clôture caisse"
        description="Rapprochement attendu / réel"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <AButton variant="secondary" onClick={() => setDrawer(null)}>
              Annuler
            </AButton>
            <AButton onClick={() => void onCreateClose()} disabled={busy}>
              {busy ? "Clôture…" : "Clôturer"}
            </AButton>
          </div>
        }
      >
        <div className="space-y-5 p-4">
          {formError ? (
            <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
              {formError}
            </p>
          ) : null}
          <AFormSection title="Rapprochement">
            <AField label="Montant attendu (TND)">
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={closeForm.expectedAmt}
                onChange={(e) =>
                  setCloseForm({ ...closeForm, expectedAmt: e.target.value })
                }
              />
            </AField>
            <AField label="Montant réel (TND)">
              <AInput
                type="number"
                min={0}
                step="0.001"
                value={closeForm.actualAmt}
                onChange={(e) =>
                  setCloseForm({ ...closeForm, actualAmt: e.target.value })
                }
              />
            </AField>
            <AField label="Date de clôture (optionnel)">
              <AInput
                type="date"
                value={closeForm.closedAt}
                onChange={(e) =>
                  setCloseForm({ ...closeForm, closedAt: e.target.value })
                }
              />
            </AField>
          </AFormSection>
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Tout écart non nul passe en attente d’approbation.
          </p>
        </div>
      </ADrawer>
    </>
  );
}

export default function CashPage() {
  return (
    <Suspense fallback={<ASkeleton />}>
      <CashWorkspace />
    </Suspense>
  );
}
