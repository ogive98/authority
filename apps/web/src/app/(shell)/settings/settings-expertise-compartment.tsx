"use client";

import Link from "next/link";
import type { Dispatch, SetStateAction } from "react";
import {
  ABadge,
  AButton,
  AEmptyState,
  AErrorState,
  AForbiddenState,
  AInput,
  ASkeleton,
} from "@/components/a";
import type { ExpertiseSlot } from "@/lib/settings";

export type ExpertiseLoad =
  | { kind: "loading" }
  | {
      kind: "ok";
      items: ExpertiseSlot[];
      pending: number;
      stubCount: number;
    }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string };

export type ExpertDraft = {
  valueLabel: string;
  lawRef: string;
  expertValidatedAt: string;
  rateBps: string;
  amountMilli: string;
  notes: string;
};

export function emptyDraft(): ExpertDraft {
  return {
    valueLabel: "",
    lawRef: "",
    expertValidatedAt: "",
    rateBps: "",
    amountMilli: "",
    notes: "",
  };
}

export function draftFromSlot(row: ExpertiseSlot): ExpertDraft {
  if (row.status !== "VALIDATED") {
    return emptyDraft();
  }
  return {
    valueLabel: row.valueSummary ?? "",
    lawRef: row.lawRef ?? "",
    expertValidatedAt: row.expertValidatedAt
      ? row.expertValidatedAt.slice(0, 10)
      : "",
    rateBps: row.rateBps != null ? String(row.rateBps) : "",
    amountMilli: row.amountMilli != null ? String(row.amountMilli) : "",
    notes: row.notes ?? "",
  };
}

function statusTone(
  status: ExpertiseSlot["status"],
  isStub?: boolean,
): "success" | "warning" | "neutral" {
  if (isStub) return "warning";
  switch (status) {
    case "VALIDATED":
      return "success";
    case "PENDING_EXPERT":
      return "warning";
    default:
      return "neutral";
  }
}

function statusLabel(
  status: ExpertiseSlot["status"],
  isStub?: boolean,
): string {
  if (isStub) return "Stub démo · à remplacer";
  switch (status) {
    case "VALIDATED":
      return "Validé expert";
    case "PENDING_EXPERT":
      return "En attente expert";
    default:
      return "N/A";
  }
}

export function slotIsStub(row: ExpertiseSlot): boolean {
  if (typeof row.isStub === "boolean") return row.isStub;
  return Boolean(
    row.notes?.includes("STUB_UNTIL_EXPERT") ||
    row.lawRef?.includes("STUB_UNTIL_EXPERT"),
  );
}

type Props = {
  expertise: ExpertiseLoad;
  drafts: Record<string, ExpertDraft>;
  formErrors: Record<string, string>;
  busyKey: string | null;
  irppBracketDrafts: Array<{
    upToMilli: string;
    rateBps: string;
    lawRef: string;
  }>;
  setIrppBracketDrafts: Dispatch<
    SetStateAction<
      Array<{ upToMilli: string; rateBps: string; lawRef: string }>
    >
  >;
  irppBracketBusy: boolean;
  irppBracketError: string | null;
  patchDraft: (key: string, patch: Partial<ExpertDraft>) => void;
  onSubmitSlot: (row: ExpertiseSlot) => void;
  onSaveIrppBrackets: () => void;
  loadExpertise: () => Promise<void>;
};

/** Compartiment « expertise » — catalogue fiscal/RH à valider par l’expert. */
export function SettingsExpertiseCompartment({
  expertise,
  drafts,
  formErrors,
  busyKey,
  irppBracketDrafts,
  setIrppBracketDrafts,
  irppBracketBusy,
  irppBracketError,
  patchDraft,
  onSubmitSlot,
  onSaveIrppBrackets,
  loadExpertise,
}: Props) {
  return (
    <section className="space-y-5">
      <p className="max-w-2xl text-[length:var(--a-text-sm)] text-a-fg-muted">
        Formulaire expert — champs{" "}
        <span className="font-medium text-a-fg">
          vides par défaut
        </span>{" "}
        (RAS, IRPP, TFP… restent vides jusqu’à saisie). Seed démo
        FODEC / timbre / CNSS / TEJ local ={" "}
        <span className="font-medium text-a-fg">
          Stub démo · à remplacer
        </span>{" "}
        (marqueur <span className="a-mono">STUB_UNTIL_EXPERT</span>) —
        ce n’est pas une validation comptable. Remplacez la référence
        légale (sans ce marqueur) pour « Valider expert ». TVA via
        moteur fiscal. TEJ = params locaux — pas de transmission API.
      </p>
      {expertise.kind === "ok" && (expertise.stubCount ?? 0) > 0 ? (
        <p className="max-w-2xl rounded-[var(--a-radius-md)] bg-a-warning-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-warning-fg">
          {expertise.stubCount} slot(s) stub démo à remplacer par le
          comptable — badge warning, pas « Validé expert ».
        </p>
      ) : null}
      {expertise.kind === "loading" ? (
        <ASkeleton className="h-48 w-full max-w-3xl" />
      ) : null}
      {expertise.kind === "forbidden" ? (
        <AForbiddenState message={expertise.message} />
      ) : null}
      {expertise.kind === "error" ? (
        <AErrorState
          message={expertise.message}
          retryable
          onRetry={() => void loadExpertise()}
        />
      ) : null}
      {expertise.kind === "ok" && expertise.items.length === 0 ? (
        <AEmptyState
          title="Aucun slot d’expertise"
          description="Le catalogue n’est pas initialisé."
        />
      ) : null}

      {expertise.kind === "ok"
        ? (() => {
            const taxItems = expertise.items.filter(
              (i) => i.domain === "tax",
            );
            const hrItems = expertise.items.filter(
              (i) => i.domain === "hr" || i.domain === "payroll",
            );
            const otherItems = expertise.items.filter(
              (i) =>
                i.domain !== "tax" &&
                i.domain !== "hr" &&
                i.domain !== "payroll",
            );
            const groups: {
              title: string;
              items: typeof expertise.items;
            }[] = [
              {
                title: "Fiscalité (TVA · FODEC · timbre · RAS · TEJ)",
                items: taxItems,
              },
              {
                title: "RH / Paie (CNSS · IRPP · TFP · FOPROLOS)",
                items: hrItems,
              },
            ];
            if (otherItems.length > 0) {
              groups.push({ title: "Autres", items: otherItems });
            }

            return groups.map((group) =>
              group.items.length === 0 ? null : (
                <div key={group.title} className="space-y-4">
                  <h2 className="text-[length:var(--a-text-sm)] font-medium uppercase tracking-wide text-a-fg-muted">
                    {group.title}
                  </h2>
                  {group.items.map((row) => {
                    if (!row.writable) {
                      return (
                        <div
                          key={row.key}
                          className="rounded-[var(--a-radius-lg)] bg-a-surface-2 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className="text-[length:var(--a-text-md)] font-medium">
                                  {row.label}
                                </h3>
                                <ABadge
                                  tone={statusTone(
                                    row.status,
                                    slotIsStub(row),
                                  )}
                                >
                                  {statusLabel(
                                    row.status,
                                    slotIsStub(row),
                                  )}
                                </ABadge>
                              </div>
                              <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                                {row.description}
                              </p>
                              {row.valueSummary ? (
                                <p className="a-mono mt-2 text-[length:var(--a-text-sm)]">
                                  {row.valueSummary}
                                  {row.lawRef
                                    ? ` · ${row.lawRef}`
                                    : ""}
                                </p>
                              ) : null}
                            </div>
                            {row.manageHref ? (
                              <Link
                                href={row.manageHref}
                                className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
                              >
                                {row.key === "tax.vat"
                                  ? "Ouvrir catalogue TVA"
                                  : "Ouvrir"}
                              </Link>
                            ) : null}
                          </div>
                        </div>
                      );
                    }

                    const draft = drafts[row.key] ?? emptyDraft();
                    const err = formErrors[row.key];
                    const stub = slotIsStub(row);
                    const canSubmit =
                      Boolean(draft.valueLabel.trim()) &&
                      Boolean(draft.lawRef.trim()) &&
                      Boolean(draft.expertValidatedAt) &&
                      !draft.lawRef.includes("STUB_UNTIL_EXPERT") &&
                      !draft.notes.includes("STUB_UNTIL_EXPERT");

                    return (
                      <div
                        key={row.key}
                        className="space-y-4 rounded-[var(--a-radius-lg)] bg-a-surface-2 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-[length:var(--a-text-md)] font-medium">
                                {row.label}
                              </h3>
                              <ABadge
                                tone={statusTone(row.status, stub)}
                              >
                                {statusLabel(row.status, stub)}
                              </ABadge>
                              <span className="a-mono text-[length:var(--a-text-xs)] text-a-fg-muted">
                                {row.key}
                              </span>
                            </div>
                            <p className="mt-1 text-[length:var(--a-text-xs)] text-a-fg-muted">
                              {row.description}
                            </p>
                            {stub ? (
                              <p className="mt-2 text-[length:var(--a-text-xs)] text-a-warning-fg">
                                Remplacez la référence légale (sans
                                STUB_UNTIL_EXPERT) pour valider en
                                expert.
                              </p>
                            ) : null}
                          </div>
                        </div>

                        {err ? (
                          <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
                            {err}
                          </p>
                        ) : null}

                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block space-y-1 sm:col-span-2">
                            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                              Libellé valeur
                            </span>
                            <AInput
                              value={draft.valueLabel}
                              onChange={(e) =>
                                patchDraft(row.key, {
                                  valueLabel: e.target.value,
                                })
                              }
                              placeholder="Vide — à saisir avec l’expert"
                            />
                          </label>
                          <label className="block space-y-1 sm:col-span-2">
                            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                              Référence légale
                            </span>
                            <AInput
                              value={draft.lawRef}
                              onChange={(e) =>
                                patchDraft(row.key, {
                                  lawRef: e.target.value,
                                })
                              }
                              placeholder="Vide — réf. expert / LF / note"
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                              Date validation expert
                            </span>
                            <AInput
                              type="date"
                              value={draft.expertValidatedAt}
                              onChange={(e) =>
                                patchDraft(row.key, {
                                  expertValidatedAt: e.target.value,
                                })
                              }
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                              Taux bps (optionnel, 100 = 1 %)
                            </span>
                            <AInput
                              value={draft.rateBps}
                              onChange={(e) =>
                                patchDraft(row.key, {
                                  rateBps: e.target.value,
                                })
                              }
                              placeholder="Vide"
                              className="a-mono"
                              disabled={
                                row.key === "hr.irpp" ||
                                row.key.startsWith("hr.irpp.abat.") ||
                                row.key === "tax.tej"
                              }
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                              Millimes (plafond / abattement annuel)
                            </span>
                            <AInput
                              value={draft.amountMilli}
                              onChange={(e) =>
                                patchDraft(row.key, {
                                  amountMilli: e.target.value,
                                })
                              }
                              placeholder="Vide"
                              className="a-mono"
                              disabled={
                                row.key === "hr.irpp" ||
                                row.key === "hr.tfp" ||
                                row.key === "hr.foprolos" ||
                                row.key === "tax.ras" ||
                                row.key === "tax.tej" ||
                                row.key === "tax.fodec"
                              }
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                              Notes
                            </span>
                            <AInput
                              value={draft.notes}
                              onChange={(e) =>
                                patchDraft(row.key, {
                                  notes: e.target.value,
                                })
                              }
                              placeholder="Vide"
                            />
                          </label>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <AButton
                            type="button"
                            disabled={
                              busyKey === row.key || !canSubmit
                            }
                            onClick={() => void onSubmitSlot(row)}
                          >
                            {stub
                              ? "Remplacer stub"
                              : row.status === "VALIDATED"
                                ? "Mettre à jour"
                                : "Valider expertise"}
                          </AButton>
                          {!canSubmit ? (
                            <span className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
                              {stub
                                ? "Retirez STUB_UNTIL_EXPERT de la réf. / notes, puis libellé + date."
                                : "Bouton actif seulement quand libellé + réf. + date sont renseignés."}
                            </span>
                          ) : null}
                        </div>

                        {row.key === "hr.irpp" ? (
                          <div className="space-y-3 border-t border-transparent pt-3">
                            <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                              Tranches annuelles (upToMilli = plafond
                              en millimes). Dernière bande ouverte
                              (plafond vide). Méthode calcul : annuel
                              ÷ 12. Jamais prérempli.
                            </p>
                            {irppBracketError ? (
                              <p className="rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
                                {irppBracketError}
                              </p>
                            ) : null}
                            {irppBracketDrafts.map((band, idx) => (
                              <div
                                key={`irpp-band-${idx}`}
                                className="grid gap-2 sm:grid-cols-3"
                              >
                                <label className="block space-y-1">
                                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                                    upToMilli{" "}
                                    {idx ===
                                    irppBracketDrafts.length - 1
                                      ? "(vide = ouvert)"
                                      : "(annuel)"}
                                  </span>
                                  <AInput
                                    value={band.upToMilli}
                                    onChange={(e) => {
                                      const next = [
                                        ...irppBracketDrafts,
                                      ];
                                      next[idx] = {
                                        ...band,
                                        upToMilli: e.target.value,
                                      };
                                      setIrppBracketDrafts(next);
                                    }}
                                    placeholder={
                                      idx ===
                                      irppBracketDrafts.length - 1
                                        ? "Ouvert"
                                        : "ex. 5000000"
                                    }
                                    className="a-mono"
                                    disabled={
                                      idx ===
                                      irppBracketDrafts.length - 1
                                    }
                                  />
                                </label>
                                <label className="block space-y-1">
                                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                                    rateBps
                                  </span>
                                  <AInput
                                    value={band.rateBps}
                                    onChange={(e) => {
                                      const next = [
                                        ...irppBracketDrafts,
                                      ];
                                      next[idx] = {
                                        ...band,
                                        rateBps: e.target.value,
                                      };
                                      setIrppBracketDrafts(next);
                                    }}
                                    className="a-mono"
                                  />
                                </label>
                                <label className="block space-y-1">
                                  <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                                    lawRef bande
                                  </span>
                                  <AInput
                                    value={band.lawRef}
                                    onChange={(e) => {
                                      const next = [
                                        ...irppBracketDrafts,
                                      ];
                                      next[idx] = {
                                        ...band,
                                        lawRef: e.target.value,
                                      };
                                      setIrppBracketDrafts(next);
                                    }}
                                    placeholder="Vide"
                                  />
                                </label>
                              </div>
                            ))}
                            <div className="flex flex-wrap gap-2">
                              <AButton
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  setIrppBracketDrafts((rows) => {
                                    const copy = [...rows];
                                    const last = copy.pop() ?? {
                                      upToMilli: "",
                                      rateBps: "0",
                                      lawRef: "",
                                    };
                                    return [
                                      ...copy,
                                      {
                                        upToMilli: "",
                                        rateBps: "0",
                                        lawRef: "",
                                      },
                                      last,
                                    ];
                                  })
                                }
                              >
                                + bande
                              </AButton>
                              <AButton
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={
                                  irppBracketDrafts.length <= 1
                                }
                                onClick={() =>
                                  setIrppBracketDrafts((rows) => {
                                    if (rows.length <= 1) return rows;
                                    const copy = [...rows];
                                    copy.splice(copy.length - 2, 1);
                                    return copy;
                                  })
                                }
                              >
                                − bande
                              </AButton>
                              <AButton
                                type="button"
                                disabled={irppBracketBusy}
                                onClick={() =>
                                  void onSaveIrppBrackets()
                                }
                              >
                                Enregistrer barème
                              </AButton>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ),
            );
          })()
        : null}
    </section>
  );
}
