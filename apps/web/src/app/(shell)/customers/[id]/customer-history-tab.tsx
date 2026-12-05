"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AButton,
  AInput,
  APageSection,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import { DispatchDialog } from "@/components/dispatch-dialog";
import {
  downloadCustomerStatementPdf,
  fetchCustomerStatement,
  type CustomerStatement,
  type CustomerStatementRow,
  type CustomerStatementRowKind,
  type StatementSection,
} from "@/lib/customers";
import { printDocument } from "@/lib/print-document";

const STATEMENT_KIND_LABELS: Record<CustomerStatementRowKind, string> = {
  OPEN_ITEM: "Créance diverse",
  INVOICE: "Facture émise",
  CREDIT_NOTE: "Avoir",
  PAYMENT: "Encaissement",
  ALLOCATION: "Affectation manuelle",
};

function statementRowHref(row: CustomerStatementRow): string | null {
  const id = row.id.replace(/^[a-z_]+:/, "");
  if (row.kind === "INVOICE") return `/finance/invoices/${id}`;
  if (row.kind === "CREDIT_NOTE") return `/finance/credit-notes/${id}`;
  if (row.kind === "PAYMENT") return `/finance/payments/${id}`;
  return null;
}

function statementCsv(statement: CustomerStatement): string {
  const esc = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    ["Date", "Type d'opération", "N°", "Facture", "Échéance", "Montant facture", "Avoir", "Encaissement", "Solde"].join(";"),
  ];
  for (const row of statement.rows) {
    const facture = row.kind === "INVOICE" || row.kind === "OPEN_ITEM" ? row.debit : "";
    const avoir = row.kind === "CREDIT_NOTE" ? row.credit : "";
    const encaissement =
      row.kind === "PAYMENT" || row.kind === "ALLOCATION" ? row.credit : "";
    lines.push(
      [
        row.date,
        STATEMENT_KIND_LABELS[row.kind],
        row.number,
        row.invoiceNumber ?? "",
        row.dueDate ?? "",
        facture,
        avoir,
        encaissement,
        row.balance,
      ]
        .map(esc)
        .join(";"),
    );
  }
  lines.push(
    ["", "Totaux", "", "", "", statement.totalDebit, statement.totalCredit, "", statement.closingBalance]
      .map(esc)
      .join(";"),
  );
  return `﻿${lines.join("\r\n")}`;
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
        {label}
      </span>
      {children}
    </label>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="a-underlay space-y-1 px-3 py-2">
      <p className="text-[length:var(--a-text-xs)] text-a-fg-muted">{label}</p>
      <p className="a-mono text-[length:var(--a-text-lg)] font-medium">{value}</p>
    </div>
  );
}

type Props = {
  customerId: string;
  customerCode: string;
  active: boolean;
};

export function CustomerHistoryTab({
  customerId,
  customerCode,
  active,
}: Props) {
  const [statement, setStatement] = useState<CustomerStatement | null>(null);
  const [statementError, setStatementError] = useState<string | null>(null);
  const [statementLoading, setStatementLoading] = useState(false);
  const [stmtFrom, setStmtFrom] = useState("");
  const [stmtTo, setStmtTo] = useState("");
  const [stmtBusy, setStmtBusy] = useState(false);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [dispatchSection, setDispatchSection] = useState<StatementSection | null>(
    null,
  );

  function openDispatch(section: StatementSection | null): void {
    setDispatchSection(section);
    setDispatchOpen(true);
  }

  const loadStatement = useCallback(async () => {
    if (!customerId) return;
    setStatementLoading(true);
    setStatementError(null);
    const res = await fetchCustomerStatement(customerId, {
      ...(stmtFrom ? { from: stmtFrom } : {}),
      ...(stmtTo ? { to: stmtTo } : {}),
    });
    setStatementLoading(false);
    if (!res.ok) {
      setStatementError(res.message);
      setStatement(null);
      return;
    }
    setStatement(res.data);
  }, [customerId, stmtFrom, stmtTo]);

  useEffect(() => {
    if (
      !customerId ||
      !active ||
      statement !== null ||
      statementLoading ||
      statementError !== null
    )
      return;
    void loadStatement();
  }, [customerId, active, statement, statementLoading, statementError, loadStatement]);

  async function onPrintStatement(
    section: StatementSection | null = null,
  ): Promise<void> {
    if (!statement || statementLoading || stmtBusy) return;
    setStmtBusy(true);
    setStatementError(null);
    const movementsSection = {
      title: `Mouvements (${statement.rows.length})`,
      columns: [
        { key: "date", label: "Date" },
        { key: "kind", label: "Type d'opération" },
        { key: "number", label: "N°" },
        { key: "invoice", label: "Facture" },
        { key: "due", label: "Échéance" },
        { key: "debit", label: "Montant facture", align: "right" as const },
        { key: "credit", label: "Avoir", align: "right" as const },
        { key: "payment", label: "Encaissement", align: "right" as const },
        { key: "balance", label: "Solde", align: "right" as const },
      ],
      rows: statement.rows.map((row) => ({
        date: row.date,
        kind: [STATEMENT_KIND_LABELS[row.kind], row.method, row.reference].filter(Boolean).join(" · "),
        number: row.number,
        invoice: row.invoiceNumber ?? "—",
        due: row.dueDate ?? "—",
        debit: row.kind === "INVOICE" || row.kind === "OPEN_ITEM" ? row.debit : "—",
        credit: row.kind === "CREDIT_NOTE" ? row.credit : "—",
        payment: row.kind === "PAYMENT" || row.kind === "ALLOCATION" ? row.credit : "—",
        balance: row.balance,
      })),
      emptyMessage: "Aucun mouvement sur la période.",
    };
    const invoicesSection = {
      title: `Situation par facture (${statement.invoices.length})`,
      lines: ["Situation actuelle des factures, et non un arrêté à la fin de la période."],
      columns: [
        { key: "number", label: "N°" },
        { key: "date", label: "Date" },
        { key: "dueDate", label: "Échéance" },
        { key: "amountTotal", label: "Montant TTC", align: "right" as const },
        { key: "amountPaid", label: "Encaissé", align: "right" as const },
        { key: "amountCredited", label: "Avoirs", align: "right" as const },
        { key: "remaining", label: "Reste dû", align: "right" as const },
      ],
      rows: statement.invoices.map((invoice) => ({
        number: invoice.number,
        date: invoice.date,
        dueDate: invoice.dueDate ?? "—",
        amountTotal: `${invoice.amountTotal} ${invoice.currency}`,
        amountPaid: `${invoice.amountPaid} ${invoice.currency}`,
        amountCredited: `${invoice.amountCredited} ${invoice.currency}`,
        remaining: `${invoice.remaining} ${invoice.currency}`,
      })),
      emptyMessage: "Aucune facture.",
    };
    const title =
      section === "MOUVEMENTS"
        ? `Mouvements du compte — ${statement.customer.name}`
        : section === "INVOICES"
          ? `Situation par facture — ${statement.customer.name}`
          : `Relevé de compte — ${statement.customer.name}`;
    try {
      await printDocument({
        title,
        orientation: "landscape",
        lines: [
          `Client : ${statement.customer.code} — ${statement.customer.name}`,
          ...(statement.customer.taxId ? [`Matricule fiscal : ${statement.customer.taxId}`] : []),
          statement.from || statement.to
            ? `Période ${statement.from ?? "…"} → ${statement.to ?? "…"}`
            : "Tout l'historique",
          `Généré le ${statement.generatedAt.slice(0, 10)} · ${statement.currency}`,
          `Solde d'ouverture : ${statement.openingBalance} ${statement.currency}`,
          `Total facturé : ${statement.totalDebit} ${statement.currency}`,
          `Avoirs + encaissements : ${statement.totalCredit} ${statement.currency}`,
          `Solde dû : ${statement.closingBalance} ${statement.currency}`,
        ],
        sections: [
          ...(section === null || section === "MOUVEMENTS"
            ? [movementsSection]
            : []),
          ...(section === null || section === "INVOICES"
            ? [invoicesSection]
            : []),
        ],
      });
    } catch {
      setStatementError("Impression indisponible.");
    } finally {
      setStmtBusy(false);
    }
  }

  async function onDownloadStatementPdf(
    section: StatementSection | null = null,
  ): Promise<void> {
    if (!customerId || stmtBusy) return;
    setStmtBusy(true);
    setStatementError(null);
    const res = await downloadCustomerStatementPdf(
      customerId,
      {
        ...(stmtFrom ? { from: stmtFrom } : {}),
        ...(stmtTo ? { to: stmtTo } : {}),
      },
      section ?? undefined,
    );
    setStmtBusy(false);
    if (!res.ok) setStatementError(res.message);
  }

  function onExportStatementCsv(): void {
    if (!statement) return;
    const blob = new Blob([statementCsv(statement)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `releve-${statement.customer.code}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!active) return null;

  return (
    <>
      <APageSection
        title="Relevé de compte"
        description="Factures émises, avoirs et encaissements — solde cumulé chronologique et reste dû par facture."
        action={
          <>
            <AButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={statementLoading}
              onClick={() => void loadStatement()}
            >
              {statementLoading ? "…" : "Actualiser"}
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              disabled={!statement || statementLoading || stmtBusy}
              onClick={() => void onPrintStatement()}
            >
              Imprimer
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              disabled={!statement}
              onClick={onExportStatementCsv}
            >
              Export CSV
            </AButton>
            <AButton
              type="button"
              size="sm"
              variant="ghost"
              disabled={!statement || stmtBusy}
              onClick={() => void onDownloadStatementPdf()}
            >
              {stmtBusy ? "…" : "Télécharger PDF"}
            </AButton>
            <AButton
              type="button"
              size="sm"
              disabled={!statement}
              onClick={() => openDispatch(null)}
            >
              Envoyer
            </AButton>
          </>
        }
      >
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Du">
            <AInput
              type="date"
              value={stmtFrom}
              onChange={(e) => setStmtFrom(e.target.value)}
            />
          </Field>
          <Field label="Au">
            <AInput
              type="date"
              value={stmtTo}
              onChange={(e) => setStmtTo(e.target.value)}
            />
          </Field>
          <AButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setStmtFrom("");
              setStmtTo("");
              setStatement(null);
              setStatementError(null);
            }}
          >
            Période complète
          </AButton>
        </div>
        {statementError ? (
          <p className="mt-3 text-[length:var(--a-text-sm)] text-a-danger">
            {statementError}
          </p>
        ) : null}
      </APageSection>

      {statementLoading ? (
        <ASkeleton className="h-32 w-full" />
      ) : statement ? (
        <>
          <APageSection title="Soldes">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi
                label="Solde d'ouverture"
                value={`${statement.openingBalance} ${statement.currency}`}
              />
              <Kpi
                label="Total facturé"
                value={`${statement.totalDebit} ${statement.currency}`}
              />
              <Kpi
                label="Avoirs + encaissements"
                value={`${statement.totalCredit} ${statement.currency}`}
              />
              <Kpi
                label="Solde dû"
                value={`${statement.closingBalance} ${statement.currency}`}
              />
            </div>
            <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
              {statement.from || statement.to
                ? `Période ${statement.from ?? "…"} → ${statement.to ?? "…"}`
                : "Tout l'historique"}{" "}
              · généré le {statement.generatedAt.slice(0, 10)}
            </p>
          </APageSection>

          <APageSection
            title="Mouvements"
            action={
              <>
                <AButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={statementLoading || stmtBusy || statement.rows.length === 0}
                  onClick={() => void onPrintStatement("MOUVEMENTS")}
                >
                  Imprimer
                </AButton>
                <AButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={stmtBusy || statement.rows.length === 0}
                  onClick={() => void onDownloadStatementPdf("MOUVEMENTS")}
                >
                  Télécharger PDF
                </AButton>
                <AButton
                  type="button"
                  size="sm"
                  disabled={statement.rows.length === 0}
                  onClick={() => openDispatch("MOUVEMENTS")}
                >
                  Envoyer
                </AButton>
              </>
            }
          >
            {statement.rows.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucun mouvement sur la période.
              </p>
            ) : (
              <ASoftTable className="min-w-[920px] whitespace-nowrap">
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Date</ASoftTh>
                    <ASoftTh>Type d&apos;opération</ASoftTh>
                    <ASoftTh>N°</ASoftTh>
                    <ASoftTh>Facture</ASoftTh>
                    <ASoftTh>Échéance</ASoftTh>
                    <ASoftTh className="text-right">
                      Montant facture
                    </ASoftTh>
                    <ASoftTh className="text-right">Avoir</ASoftTh>
                    <ASoftTh className="text-right">Encaissement</ASoftTh>
                    <ASoftTh className="text-right">Solde</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {statement.rows.map((row) => {
                    const href = statementRowHref(row);
                    const isDebit =
                      row.kind === "INVOICE" || row.kind === "OPEN_ITEM";
                    const isCreditNote = row.kind === "CREDIT_NOTE";
                    const isPayment =
                      row.kind === "PAYMENT" || row.kind === "ALLOCATION";
                    return (
                      <ASoftTr key={row.id}>
                        <ASoftTd className="a-mono text-a-fg-muted">
                          {row.date}
                        </ASoftTd>
                        <ASoftTd>
                          {STATEMENT_KIND_LABELS[row.kind]}
                          {row.method ? (
                            <span className="text-a-fg-muted">
                              {" "}
                              · {row.method}
                            </span>
                          ) : null}
                        </ASoftTd>
                        <ASoftTd className="a-mono">
                          {href ? (
                            <Link
                              href={href}
                              className="text-a-accent hover:underline"
                            >
                              {row.number}
                            </Link>
                          ) : (
                            row.number
                          )}
                        </ASoftTd>
                        <ASoftTd className="a-mono text-a-fg-muted">
                          {row.invoiceNumber ?? "—"}
                        </ASoftTd>
                        <ASoftTd className="a-mono text-a-fg-muted">
                          {row.dueDate ?? "—"}
                        </ASoftTd>
                        <ASoftTd className="a-mono text-right">
                          {isDebit
                            ? `${row.debit} ${statement.currency}`
                            : "—"}
                        </ASoftTd>
                        <ASoftTd className="a-mono text-right">
                          {isCreditNote
                            ? `${row.credit} ${statement.currency}`
                            : "—"}
                        </ASoftTd>
                        <ASoftTd className="a-mono text-right">
                          {isPayment
                            ? `${row.credit} ${statement.currency}`
                            : "—"}
                        </ASoftTd>
                        <ASoftTd className="a-mono text-right font-medium">
                          {row.balance} {statement.currency}
                        </ASoftTd>
                      </ASoftTr>
                    );
                  })}
                </tbody>
              </ASoftTable>
            )}
          </APageSection>

          <APageSection
            title="Situation par facture"
            action={
              <>
                <AButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={statementLoading || stmtBusy || statement.invoices.length === 0}
                  onClick={() => void onPrintStatement("INVOICES")}
                >
                  Imprimer
                </AButton>
                <AButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={stmtBusy || statement.invoices.length === 0}
                  onClick={() => void onDownloadStatementPdf("INVOICES")}
                >
                  Télécharger PDF
                </AButton>
                <AButton
                  type="button"
                  size="sm"
                  disabled={statement.invoices.length === 0}
                  onClick={() => openDispatch("INVOICES")}
                >
                  Envoyer
                </AButton>
              </>
            }
          >
            {statement.invoices.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune facture émise sur la période.
              </p>
            ) : (
              <ASoftTable className="min-w-[680px] whitespace-nowrap">
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>N°</ASoftTh>
                    <ASoftTh>Date</ASoftTh>
                    <ASoftTh>Échéance</ASoftTh>
                    <ASoftTh className="text-right">Montant TTC</ASoftTh>
                    <ASoftTh className="text-right">Encaissé</ASoftTh>
                    <ASoftTh className="text-right">Avoirs</ASoftTh>
                    <ASoftTh className="text-right">Reste dû</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {statement.invoices.map((inv) => (
                    <ASoftTr key={inv.id}>
                      <ASoftTd className="a-mono">
                        <Link
                          href={`/finance/invoices/${inv.id}`}
                          className="text-a-accent hover:underline"
                        >
                          {inv.number}
                        </Link>
                      </ASoftTd>
                      <ASoftTd className="a-mono text-a-fg-muted">
                        {inv.date}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-a-fg-muted">
                        {inv.dueDate ?? "—"}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-right">
                        {inv.amountTotal} {inv.currency}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-right">
                        {inv.amountPaid} {inv.currency}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-right">
                        {inv.amountCredited} {inv.currency}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-right font-medium">
                        {inv.remaining} {inv.currency}
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </APageSection>
        </>
      ) : null}

      <DispatchDialog
        open={dispatchOpen}
        onOpenChange={setDispatchOpen}
        target={
          customerId
            ? {
                kind: "statement",
                id: customerId,
                label:
                  dispatchSection === "MOUVEMENTS"
                    ? `Mouvements du relevé ${customerCode}`
                    : dispatchSection === "INVOICES"
                      ? `Situation des factures — relevé ${customerCode}`
                      : `Relevé de compte ${customerCode}`,
                from: stmtFrom || null,
                to: stmtTo || null,
                section: dispatchSection,
              }
            : null
        }
      />
    </>
  );
}
