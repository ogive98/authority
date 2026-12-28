"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ABadge,
  AButton,
  ADrawer,
  AEmptyState,
  AErrorState,
  AField,
  AFilterBar,
  AForbiddenState,
  AFormSection,
  AInput,
  AKpiCard,
  AListUtilities,
  APageBody,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { ATabs } from "@/components/a/a-tabs";
import { softSelect } from "@/lib/d294-ui";
import {
  assignFuelCard,
  createFuelCard,
  FLEET_FUEL_CARD_STATUS_LABELS,
  fetchFuelCards,
  fetchFuelCardAssignments,
  fetchFuelCardsOverview,
  fetchFleetDrivers,
  releaseFuelCard,
  updateFuelCard,
  type FleetFuelCard,
  type FleetFuelCardAssignment,
  type FleetFuelCardStatus,
  type FleetFuelCardsOverview,
  type FleetFuelCardUsage,
  type FleetDriverEmployee,
} from "@/lib/fleet";
import { LAYOUT_ACTIONS } from "@/lib/layout-actions";
import { useUiT } from "@/lib/i18n/route-labels";
import { formatIntlNumber } from "@/lib/i18n/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: FleetFuelCard[]; overview: FleetFuelCardsOverview }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

type CardForm = {
  id: string | null;
  label: string;
  provider: string;
  last4: string;
  notes: string;
  status: FleetFuelCardStatus;
};

type AssignForm = { cardId: string; employeeId: string };

const STATUS_CHIPS: Array<{ id: "" | FleetFuelCardStatus; label: string }> = [
  { id: "", label: "Toutes" },
  { id: "ACTIVE", label: "Active" },
  { id: "BLOCKED", label: "Bloquée" },
  { id: "ARCHIVED", label: "Archivée" },
];

function statusTone(
  s: FleetFuelCardStatus,
): "success" | "warning" | "danger" | "neutral" {
  if (s === "ACTIVE") return "success";
  if (s === "BLOCKED") return "warning";
  return "neutral";
}

function todayLocalIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function num(
  value: number | null | undefined,
  locale: string,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return formatIntlNumber(value, locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function periodDays(fromIso: string, toIso: string): number | null {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000) + 1;
}

export default function FleetFuelCardsPage() {
  const { t, locale } = useUiT();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | FleetFuelCardStatus>("");
  const [from, setFrom] = useState(() => shiftIso(todayLocalIsoDate(), -29));
  const [to, setTo] = useState(() => todayLocalIsoDate());

  const [cardDrawer, setCardDrawer] = useState(false);
  const [cardForm, setCardForm] = useState<CardForm | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState<AssignForm | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyCard, setHistoryCard] = useState<FleetFuelCard | null>(null);
  const [history, setHistory] = useState<FleetFuelCardAssignment[]>([]);
  const [historyState, setHistoryState] = useState<
    "loading" | "ok" | "error"
  >("loading");
  const [drivers, setDrivers] = useState<FleetDriverEmployee[]>([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const load = useCallback(
    async (query?: string, status?: "" | FleetFuelCardStatus) => {
      setState({ kind: "loading" });
      setPageError(null);
      const [cards, overview] = await Promise.all([
        fetchFuelCards({ q: query, status: status || undefined }),
        fetchFuelCardsOverview({ from, to }),
      ]);
      const first = !cards.ok ? cards : !overview.ok ? overview : null;
      if (!cards.ok || !overview.ok) {
        const fail = first;
        if (fail) {
          if (fail.status === 403) {
            setState({ kind: "forbidden", message: fail.message });
            return;
          }
          setState({ kind: "error", message: fail.message });
          return;
        }
        return;
      }
      setState({
        kind: "ok",
        items: cards.data.items,
        overview: overview.data,
      });
    },
    [from, to],
  );

  useEffect(() => {
    void load(q, statusFilter);
  }, [load, q, statusFilter]);

  useEffect(() => {
    void (async () => {
      try {
        const page = await fetchFleetDrivers();
        setDrivers(page.items.filter((d) => d.status === "ACTIVE"));
      } catch {
        setDrivers([]);
      }
    })();
  }, []);

  const usageByCard = useMemo(() => {
    const map = new Map<string, FleetFuelCardUsage>();
    if (state.kind === "ok") {
      for (const card of state.overview.cards) map.set(card.id, card.usage);
    }
    return map;
  }, [state]);

  const activeCount = useMemo(
    () =>
      state.kind === "ok"
        ? state.items.filter((c) => c.status === "ACTIVE").length
        : 0,
    [state],
  );

  const activeDrivers = useMemo(
    () => drivers.filter((d) => d.status === "ACTIVE"),
    [drivers],
  );

  function openCreate() {
    setCardForm({
      id: null,
      label: "",
      provider: "",
      last4: "",
      notes: "",
      status: "ACTIVE",
    });
    setFormError(null);
    setCardDrawer(true);
  }

  function openEdit(card: FleetFuelCard) {
    setCardForm({
      id: card.id,
      label: card.label,
      provider: card.provider ?? "",
      last4: card.last4,
      notes: card.notes ?? "",
      status: card.status,
    });
    setFormError(null);
    setCardDrawer(true);
  }

  async function onSaveCard() {
    if (!cardForm) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = cardForm.id
        ? await updateFuelCard(cardForm.id, {
            label: cardForm.label.trim(),
            provider: cardForm.provider.trim() || undefined,
            status: cardForm.status,
            notes: cardForm.notes.trim() || undefined,
          })
        : await createFuelCard({
            label: cardForm.label.trim(),
            provider: cardForm.provider.trim() || undefined,
            last4: cardForm.last4.trim(),
            notes: cardForm.notes.trim() || undefined,
          });
      if (!res.ok) {
        setFormError(res.code ? `${res.code} — ${res.message}` : res.message);
        return;
      }
      setCardDrawer(false);
      await load(q, statusFilter);
    } finally {
      setBusy(false);
    }
  }

  function openAssign(card: FleetFuelCard) {
    setFormError(null);
    setAssignForm({ cardId: card.id, employeeId: activeDrivers[0]?.id ?? "" });
    setAssignOpen(true);
  }

  async function onAssign() {
    if (!assignForm) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await assignFuelCard(assignForm.cardId, {
        employeeId: assignForm.employeeId,
      });
      if (!res.ok) {
        setFormError(res.code ? `${res.code} — ${res.message}` : res.message);
        return;
      }
      setAssignOpen(false);
      await load(q, statusFilter);
    } finally {
      setBusy(false);
    }
  }

  async function onRelease(cardId: string) {
    setBusy(true);
    setPageError(null);
    try {
      const res = await releaseFuelCard(cardId);
      if (!res.ok) {
        setPageError(res.message);
        return;
      }
      await load(q, statusFilter);
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(card: FleetFuelCard) {
    setHistoryCard(card);
    setHistoryState("loading");
    setHistoryOpen(true);
    const res = await fetchFuelCardAssignments(card.id);
    if (!res.ok) {
      setHistoryState("error");
      setPageError(res.message);
      return;
    }
    setHistory(res.data.items);
    setHistoryState("ok");
  }

  const overview = state.kind === "ok" ? state.overview : null;

  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="Flotte"
        title={t("Cartes carburant")}
        description={t(
          "Registre des cartes, affectation aux livreurs et suivi des pleins par carte et par chauffeur.",
        )}
        primary={
          <AButton type="button" size="sm" onClick={openCreate}>
            {t("Nouvelle carte")}
          </AButton>
        }
      />
      <APageBody>
        {state.kind === "loading" && <ASkeleton className="h-40 w-full" />}
        {state.kind === "forbidden" && (
          <AForbiddenState message={state.message} />
        )}
        {state.kind === "error" && <AErrorState message={state.message} />}
        {pageError && (
          <p className="mb-3 text-[length:var(--a-text-sm)] text-a-danger">
            {pageError}
          </p>
        )}

        {overview && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AKpiCard
              label={t("Cartes actives")}
              value={String(activeCount)}
              deltaTone={activeCount > 0 ? "success" : "neutral"}
            />
            <AKpiCard
              label={t("Pleins sur la période")}
              value={String(overview.totals.fills)}
              delta={`${num(overview.totals.liters, locale)} L`}
              deltaTone={overview.totals.fills > 0 ? "success" : "neutral"}
            />
            <AKpiCard
              label={t("Carburant facturé")}
              value={`${num(overview.totals.amountTnd, locale)} TND`}
            />
            <AKpiCard
              label={t("Période")}
              value={(() => {
                const days = periodDays(overview.from, overview.to);
                return days === null
                  ? "—"
                  : `${formatIntlNumber(days, locale)} ${t("jours")}`;
              })()}
              delta={t("modifiable")}
            />
          </div>
        )}

        <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            {state.kind === "ok" && (
              <AFilterBar
                search={
                  <AInput
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t("Libellé, fournisseur ou 4 derniers chiffres…")}
                    aria-label={t("Recherche cartes carburant")}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void load(q, statusFilter);
                    }}
                  />
                }
                filters={
                  <>
                    <ATabs
                      ariaLabel={t("Filtrer par statut")}
                      value={statusFilter || "all"}
                      onValueChange={(id) => {
                        setStatusFilter(
                          (id === "all" ? "" : id) as "" | FleetFuelCardStatus,
                        );
                      }}
                      items={STATUS_CHIPS.map((chip) => ({
                        id: chip.id || "all",
                        label: chip.label,
                      }))}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                        {t("Du")}
                        <AInput
                          value={from}
                          onChange={(e) => setFrom(e.target.value)}
                          aria-label={t("Date de début")}
                        />
                      </label>
                      <label className="flex items-center gap-1 text-[length:var(--a-text-sm)] text-a-fg-muted">
                        {t("Au")}
                        <AInput
                          value={to}
                          onChange={(e) => setTo(e.target.value)}
                          aria-label={t("Date de fin")}
                        />
                      </label>
                    </div>
                  </>
                }
                utilities={
                  <AListUtilities
                    onFilter={() => void load(q, statusFilter)}
                  />
                }
              />
            )}

            {state.kind === "ok" && state.items.length === 0 && (
              <AEmptyState
                title={t("Aucune carte carburant")}
                description={t(
                  "Créez la première carte pour suivre qui fait le plein avec quelle carte.",
                )}
                actionLabel={t("Nouvelle carte")}
                onAction={openCreate}
              />
            )}
            {state.kind === "ok" && state.items.length > 0 && (
              <ASoftTable>
                <ASoftThead>
                  <tr>
                    <th>{t("Carte")}</th>
                    <th>{t("Titulaire")}</th>
                    <th>{t("Statut")}</th>
                    <th>{t("Utilisation période")}</th>
                    <th className="text-right">{t("Actions")}</th>
                  </tr>
                </ASoftThead>
                <tbody>
                  {state.items.map((card) => {
                    const usage = usageByCard.get(card.id);
                    return (
                      <ASoftTr key={card.id}>
                        <td>
                          <p className="font-medium">{card.label}</p>
                          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                            {card.provider ? `${card.provider} · ` : ""}···
                            {card.last4}
                          </p>
                        </td>
                        <td>
                          {card.holder ? (
                            <>
                              <p>{card.holder.employeeName}</p>
                              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                                {card.holder.employeeMatricule ??
                                  t("sans matricule")}{" "}
                                · {card.holder.assignedAt.slice(0, 10)}
                              </p>
                            </>
                          ) : (
                            <span className="text-a-fg-muted">—</span>
                          )}
                        </td>
                        <td>
                          <ABadge tone={statusTone(card.status)}>
                            {FLEET_FUEL_CARD_STATUS_LABELS[card.status]}
                          </ABadge>
                        </td>
                        <td className="a-tabular">
                          {usage && usage.fills > 0 ? (
                            <>
                              {usage.fills} {t("plein(s)")} ·{" "}
                              {num(usage.liters, locale)} L ·{" "}
                              {num(usage.amountTnd, locale)} TND
                            </>
                          ) : (
                            <span className="text-a-fg-muted">
                              {t("aucun plein")}
                            </span>
                          )}
                        </td>
                        <td className="text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            <AButton
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => openEdit(card)}
                            >
                              {LAYOUT_ACTIONS.edit}
                            </AButton>
                            {card.status === "ACTIVE" && (
                              <>
                                <AButton
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  disabled={
                                    busy ||
                                    activeDrivers.length === 0 ||
                                    !card.holder
                                  }
                                  onClick={() => openAssign(card)}
                                >
                                  {card.holder
                                    ? t("Réaffecter")
                                    : t("Affecter")}
                                </AButton>
                                {card.holder && (
                                  <AButton
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() => void onRelease(card.id)}
                                  >
                                    {t("Retirer")}
                                  </AButton>
                                )}
                              </>
                            )}
                            <AButton
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void openHistory(card)}
                            >
                              {t("Historique")}
                            </AButton>
                          </div>
                        </td>
                      </ASoftTr>
                    );
                  })}
                </tbody>
              </ASoftTable>
            )}
          </div>

          {overview && overview.byDriver.length > 0 && (
            <aside className="a-card rounded-[var(--a-radius-md)] p-4">
              <h2 className="a-card-title mb-3 text-[length:var(--a-text-base)] font-medium">
                {t("Pleins par livreur")}
              </h2>
              <ul className="space-y-3">
                {overview.byDriver.map((row) => (
                  <li
                    key={row.employeeId ?? "unassigned"}
                    className="flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-[length:var(--a-text-sm)] font-medium">
                        {row.employeeName}
                      </p>
                      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                        {row.fills} {t("plein(s)")} ·{" "}
                        {num(row.liters, locale)} L
                      </p>
                    </div>
                    <p className="a-mono a-tabular text-[length:var(--a-text-sm)]">
                      {num(row.amountTnd, locale)} TND
                    </p>
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </div>
      </APageBody>

      <ADrawer
        open={cardDrawer}
        onOpenChange={setCardDrawer}
        title={cardForm?.id ? t("Modifier la carte") : t("Nouvelle carte")}
      >
        {cardForm && (
          <div className="space-y-5 p-4">
            {formError && (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            )}
            <AFormSection title={t("Identité")}>
              <AField label={t("Libellé")}>
                <AInput
                  value={cardForm.label}
                  onChange={(e) =>
                    setCardForm({ ...cardForm, label: e.target.value })
                  }
                  placeholder={t("Ex. Carte Amine")}
                />
              </AField>
              <AField label={t("Fournisseur")}>
                <AInput
                  value={cardForm.provider}
                  onChange={(e) =>
                    setCardForm({ ...cardForm, provider: e.target.value })
                  }
                  placeholder={t("Ex. Total, Shell, Ola Energy")}
                />
              </AField>
              <AField label={t("4 derniers chiffres")}>
                <AInput
                  value={cardForm.last4}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "");
                    setCardForm({ ...cardForm, last4: digits.slice(0, 4) });
                  }}
                  inputMode="numeric"
                  placeholder="1234"
                />
              </AField>
            </AFormSection>
            {cardForm.id && (
              <AFormSection title={t("Statut")}>
                <AField label={t("Statut")}>
                  <select
                    className={softSelect}
                    value={cardForm.status}
                    onChange={(e) =>
                      setCardForm({
                        ...cardForm,
                        status: e.target.value as FleetFuelCardStatus,
                      })
                    }
                  >
                    {(
                      ["ACTIVE", "BLOCKED", "ARCHIVED"] as FleetFuelCardStatus[]
                    ).map((s) => (
                      <option key={s} value={s}>
                        {FLEET_FUEL_CARD_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </AField>
              </AFormSection>
            )}
            <AFormSection title={t("Notes")}>
              <AField label={t("Notes")}>
                <AInput
                  value={cardForm.notes}
                  onChange={(e) =>
                    setCardForm({ ...cardForm, notes: e.target.value })
                  }
                />
              </AField>
            </AFormSection>
            <div className="flex justify-end gap-2 pt-2">
              <AButton
                type="button"
                variant="secondary"
                onClick={() => setCardDrawer(false)}
              >
                {LAYOUT_ACTIONS.cancel}
              </AButton>
              <AButton
                type="button"
                disabled={busy || !cardForm.label.trim() || cardForm.last4.length !== 4}
                onClick={() => void onSaveCard()}
              >
                {LAYOUT_ACTIONS.save}
              </AButton>
            </div>
          </div>
        )}
      </ADrawer>

      <ADrawer
        open={assignOpen}
        onOpenChange={setAssignOpen}
        title={t("Affecter la carte à un livreur")}
      >
        {assignForm && (
          <div className="space-y-5 p-4">
            {formError && (
              <p className="text-[length:var(--a-text-sm)] text-a-danger">
                {formError}
              </p>
            )}
            {activeDrivers.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                {t(
                  "Aucun livreur actif. Ajoutez un salarié actif dans Ressources humaines.",
                )}
              </p>
            ) : (
              <AFormSection title={t("Livreur")}>
                <AField label={t("Livreur")}>
                  <select
                    className={softSelect}
                    value={assignForm.employeeId}
                    onChange={(e) =>
                      setAssignForm({
                        ...assignForm,
                        employeeId: e.target.value,
                      })
                    }
                  >
                    {activeDrivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.displayName} · {d.matricule}
                      </option>
                    ))}
                  </select>
                </AField>
                <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                  {t(
                    "Le titulaire actuel est automatiquement désaffecté. L’historique est conservé.",
                  )}
                </p>
              </AFormSection>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <AButton
                type="button"
                variant="secondary"
                onClick={() => setAssignOpen(false)}
              >
                {LAYOUT_ACTIONS.cancel}
              </AButton>
              <AButton
                type="button"
                disabled={busy || !assignForm.employeeId}
                onClick={() => void onAssign()}
              >
                {LAYOUT_ACTIONS.assign}
              </AButton>
            </div>
          </div>
        )}
      </ADrawer>

      <ADrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title={
          historyCard
            ? `${t("Historique")} — ${historyCard.label}`
            : t("Historique")
        }
      >
        <div className="space-y-3 p-4">
          {historyState === "loading" && <ASkeleton className="h-32 w-full" />}
          {historyState === "error" && (
            <AErrorState message={pageError ?? ""} />
          )}
          {historyState === "ok" && history.length === 0 && (
            <AEmptyState
              title={t("Aucune affectation")}
              description={t("Cette carte n’a jamais été affectée à un livreur.")}
            />
          )}
          {historyState === "ok" && history.length > 0 && (
            <ASoftTable>
              <ASoftThead>
                <tr>
                  <th>{t("Livreur")}</th>
                  <th>{t("Du")}</th>
                  <th>{t("Au")}</th>
                </tr>
              </ASoftThead>
              <tbody>
                {history.map((row) => (
                  <ASoftTr key={row.id}>
                    <td>
                      {row.employeeName}
                      {row.employeeMatricule ? (
                        <span className="text-a-fg-muted">
                          {" "}
                          · {row.employeeMatricule}
                        </span>
                      ) : null}
                    </td>
                    <td className="a-tabular">{row.assignedAt.slice(0, 10)}</td>
                    <td className="a-tabular">
                      {row.releasedAt ? row.releasedAt.slice(0, 10) : t("—")}
                    </td>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          )}
        </div>
      </ADrawer>
    </div>
  );
}
