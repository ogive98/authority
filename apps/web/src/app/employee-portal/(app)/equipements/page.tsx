"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AKpiCard,
  APageBody,
  APageSection,
  AScreenHeader,
  ASkeleton,
  ASoftTable,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { useIntlLocale } from "@/hooks/use-intl-locale";
import { formatIntlNumber } from "@/lib/i18n/format";
import {
  acknowledgePortalPpe,
  downloadPortalPpeDischarge,
  EMPLOYEE_PORTAL_API,
  portalPpeConditionLabel,
  portalPpeStatusLabel,
  portalPpeStatusTone,
  type PortalPpeIssue,
} from "@/lib/employee-portal";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; items: PortalPpeIssue[] }
  | { kind: "error"; message: string };

export default function EmployeePortalEquipementsPage() {
  const intl = useIntlLocale();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch(EMPLOYEE_PORTAL_API.ppe, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        setState({
          kind: "error",
          message:
            res.status === 403
              ? "Module RH indisponible pour votre société."
              : "Impossible de charger vos équipements.",
        });
        return;
      }
      const body = (await res.json()) as { items: PortalPpeIssue[] };
      setState({ kind: "ok", items: body.items });
    } catch {
      setState({ kind: "error", message: "Réseau indisponible." });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onAcknowledge(id: string) {
    setBusyId(id);
    setActionError(null);
    const result = await acknowledgePortalPpe(id);
    if (!result.ok) setActionError(result.message);
    setBusyId(null);
    await load();
  }

  async function onDownload(id: string) {
    setBusyId(id);
    setActionError(null);
    const result = await downloadPortalPpeDischarge(id);
    if (!result.ok) setActionError(result.message);
    setBusyId(null);
  }

  const items = state.kind === "ok" ? state.items : [];
  const onIssue = items.filter((row) => row.status === "ISSUED");
  const pending = onIssue.filter((row) => !row.acknowledgedAt);

  return (
    <>
      <AScreenHeader
        kicker="Portail employé"
        title="Mes équipements"
        description="Tenues et EPI remis — validation de la décharge et suivi des restitutions."
      />
      <APageBody>
        {actionError ? (
          <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
            {actionError}
          </p>
        ) : null}

        {state.kind === "ok" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <AKpiCard label="Équipements détenus" value={String(onIssue.length)} />
            <AKpiCard
              label="Décharges à signer"
              value={String(pending.length)}
              deltaTone={pending.length > 0 ? "warning" : "neutral"}
              delta={pending.length > 0 ? "à valider" : undefined}
            />
            <AKpiCard label="Restitutions" value={String(items.filter((row) => row.status === "RETURNED").length)} />
          </div>
        ) : null}

        {state.kind === "loading" ? (
          <ASkeleton className="h-40 w-full" />
        ) : null}
        {state.kind === "error" ? (
          <AErrorState
            message={state.message}
            retryable
            onRetry={() => void load()}
          />
        ) : null}
        {state.kind === "ok" && items.length === 0 ? (
          <AEmptyState
            title="Aucun équipement"
            description="Les tenues et EPI remis par votre employeur apparaîtront ici."
          />
        ) : null}
        {state.kind === "ok" && items.length > 0 ? (
          <APageSection title="Historique" bare>
            <ASoftTable className="min-w-[760px]">
              <ASoftThead>
                <tr>
                  <th className="a-table-cell font-medium">Article</th>
                  <th className="a-table-cell font-medium">Taille</th>
                  <th className="a-table-cell font-medium">Quantité</th>
                  <th className="a-table-cell font-medium">Remis le</th>
                  <th className="a-table-cell font-medium">État</th>
                  <th className="a-table-cell font-medium">Statut</th>
                  <th className="a-table-cell font-medium">Décharge</th>
                  <th className="a-table-cell font-medium">Actions</th>
                </tr>
              </ASoftThead>
              <tbody>
                {items.map((row) => (
                  <ASoftTr key={row.id}>
                    <td className="a-table-cell">
                      <span className="a-mono">{row.itemCode}</span> — {row.itemName}
                    </td>
                    <td className="a-mono a-table-cell">{row.itemSize ?? "—"}</td>
                    <td className="a-mono a-tabular a-table-cell">
                      {formatIntlNumber(Number(row.quantity), intl)} {row.unit}
                    </td>
                    <td className="a-mono a-tabular a-table-cell">{row.issuedAt}</td>
                    <td className="a-table-cell">
                      {row.status === "RETURNED" && row.returnCondition
                        ? portalPpeConditionLabel(row.returnCondition)
                        : portalPpeConditionLabel(row.condition)}
                    </td>
                    <td className="a-table-cell">
                      <ABadge tone={portalPpeStatusTone(row.status)}>
                        {portalPpeStatusLabel(row.status)}
                      </ABadge>
                    </td>
                    <td className="a-table-cell text-a-fg-muted">
                      {row.acknowledgedAt
                        ? `Signée le ${row.acknowledgedAt.slice(0, 10)}`
                        : "À signer"}
                    </td>
                    <td className="a-table-cell">
                      <div className="flex flex-wrap gap-1">
                        {!row.acknowledgedAt && row.status !== "LOST" ? (
                          <AButton
                            type="button"
                            size="sm"
                            disabled={busyId === row.id}
                            onClick={() => void onAcknowledge(row.id)}
                          >
                            Valider
                          </AButton>
                        ) : null}
                        <AButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyId === row.id}
                          onClick={() => void onDownload(row.id)}
                        >
                          Décharge PDF
                        </AButton>
                      </div>
                    </td>
                  </ASoftTr>
                ))}
              </tbody>
            </ASoftTable>
          </APageSection>
        ) : null}
      </APageBody>
    </>
  );
}
